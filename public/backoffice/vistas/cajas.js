// Cajas: estado de cada caja registradora y cortes (turnos).
import { html, ico, montar, vacio, cargando, abrirModal, aviso, avisarError, conCarga, pedirTexto, confirmar } from '../../compartido/ui.js';
import { estado, alCambiar, zona, guardarCaja, listarTurnos, obtenerTurno, ventasDeTurno, observarVentasDelDia, cerrarTurno } from '../../compartido/datos.js';
import { dinero, fechaHora, resumirTurno, diaLocal, sumarDias, aCentavos, METODOS } from '../../compartido/calculos.js';
import { abrirDetalleVenta, insigniaVenta } from '../../compartido/componentes.js';
import { imprimir, htmlCorte } from '../../compartido/recibo.js';

export function vista(el) {
  let turnos = null; let recientes = [];
  const abiertos = new Map(); // turno_id → turno

  montar(el, html`
    <div class="fila-entre mb-2"><h3>Cajas registradoras</h3>
      <button type="button" class="btn btn-pri" data-nueva>${ico('plus', 17)} Nueva caja</button></div>
    <div class="rejilla rejilla-3" data-cajas></div>
    <div class="fila-entre mt-4 mb-2"><h3>Historial de cortes</h3>
      <button type="button" class="btn btn-sec btn-ch" data-recargar>${ico('refresh-cw', 15)} Actualizar</button></div>
    <section class="tarjeta" data-turnos></section>`);

  const pintarCajas = () => {
    montar(el.querySelector('[data-cajas]'), estado.cajas.map((c) => {
      const turno = c.turno_id ? abiertos.get(c.turno_id) : null;
      const ventas = c.turno_id ? recientes.filter((v) => v.turno_id === c.turno_id) : [];
      const r = turno ? resumirTurno(turno, ventas) : null;
      return html`<article class="tarjeta caja-tarjeta ${c.turno_id ? 'abierta' : ''}">
        <div class="cab">
          <div class="luz">${ico(c.turno_id ? 'door-open' : 'lock', 21)}</div>
          <div class="crece"><h3>${c.nombre}</h3>
            <div class="chico texto-3">${c.activa === false ? 'Desactivada' : c.turno_id ? (turno ? `Abierta por ${turno.abierto_por?.nombre || '—'} · ${fechaHora(turno.abierto, zona())}` : 'Abierta') : 'Cerrada'}</div></div>
          <button type="button" class="btn-icono" data-editar="${c.id}" aria-label="Editar caja">${ico('pencil', 16)}</button>
        </div>
        ${r ? html`<div class="caja-cifras">
            <div><span>Ventas</span><strong>${dinero(r.total)}</strong></div>
            <div><span>Tickets</span><strong>${r.transacciones}</strong></div>
            <div><span>Efectivo en caja</span><strong>${dinero(r.efectivo_esperado)}</strong></div>
          </div>
          <button type="button" class="btn btn-sec btn-ch" data-turno="${c.turno_id}">${ico('clipboard-list', 15)} Ver corte parcial</button>`
        : html`<p class="chico texto-3">${c.activa === false ? 'No aparece en la app de Caja.' : 'Se abre desde la app de Caja al iniciar el día.'}</p>`}
      </article>`;
    }));
  };

  const pintarTurnos = () => {
    const cont = el.querySelector('[data-turnos]');
    if (!turnos) { montar(cont, cargando()); return; }
    if (!turnos.length) { montar(cont, vacio({ icono: 'clipboard-list', titulo: 'Aún no hay cortes', texto: 'Cuando se abra y cierre una caja, su corte aparecerá aquí.' })); return; }
    montar(cont, html`<div class="tabla-caja"><table class="tabla">
      <thead><tr><th>Caja</th><th>Apertura</th><th>Cierre</th><th>Abrió / cerró</th><th class="der">Ventas</th><th class="der">Esperado</th><th class="der">Contado</th><th class="der">Diferencia</th></tr></thead>
      <tbody>${turnos.map((t) => html`<tr class="clic" data-turno="${t.id}">
        <td class="fuerte nowrap">${t.caja_nombre}</td>
        <td class="num">${fechaHora(t.abierto, zona())}</td>
        <td class="num">${t.estado === 'cerrado' ? fechaHora(t.cerrado, zona()) : html`<span class="insignia insignia-ok">Abierto</span>`}</td>
        <td class="texto-2">${t.abierto_por?.nombre || '—'}${t.cerrado_por ? ` / ${t.cerrado_por.nombre}` : ''}</td>
        <td class="der num">${t.resumen ? dinero(t.resumen.total) : '—'}</td>
        <td class="der num">${t.efectivo_esperado != null ? dinero(t.efectivo_esperado) : '—'}</td>
        <td class="der num">${t.efectivo_contado != null ? dinero(t.efectivo_contado) : '—'}</td>
        <td class="der num fuerte ${t.diferencia < 0 ? 'negativo' : t.diferencia > 0 ? 'positivo' : ''}">${t.diferencia == null ? '—' : t.diferencia === 0 ? 'Sin diferencia' : `${t.diferencia > 0 ? '+' : '−'}${dinero(Math.abs(t.diferencia))}`}</td>
      </tr>`)}</tbody></table></div>`);
  };

  const cargarTurnos = async () => {
    try {
      turnos = await listarTurnos(80);
      abiertos.clear();
      turnos.filter((t) => t.estado === 'abierto').forEach((t) => abiertos.set(t.id, t));
    } catch (e) { avisarError(e); turnos = []; }
    pintarTurnos(); pintarCajas();
  };

  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-nueva]')) {
      const nombre = await pedirTexto({ titulo: 'Nueva caja', etiqueta: 'Nombre de la caja', valor: `Caja ${estado.cajas.length + 1}`, textoSi: 'Crear' });
      if (nombre) guardarCaja(null, { nombre }).then(() => aviso('Caja creada. Cree su cuenta de acceso en Ajustes → Accesos.', 'info', 6000)).catch(avisarError);
      return;
    }
    if (e.target.closest('[data-recargar]')) { turnos = null; pintarTurnos(); cargarTurnos(); return; }
    const ed = e.target.closest('[data-editar]');
    if (ed) { editarCaja(estado.cajas.find((c) => c.id === ed.dataset.editar)); return; }
    const t = e.target.closest('[data-turno]');
    if (t) abrirCorte(t.dataset.turno, cargarTurnos);
  });

  // Las ventas de turnos abiertos casi siempre son de hoy o de ayer.
  const bajas = [
    alCambiar('cajas', () => { pintarCajas(); cargarTurnos(); }),
    observarVentasDelDia(sumarDias(diaLocal(new Date(), zona()), -1), (l) => { recientes = l; pintarCajas(); }),
  ];
  pintarCajas(); pintarTurnos(); cargarTurnos();
  return () => bajas.forEach((b) => b());
}

function editarCaja(caja) {
  if (!caja) return;
  const m = abrirModal({
    titulo: 'Editar caja', ancho: 'ch',
    cuerpo: html`<form id="form-caja" class="col" style="gap:14px">
      <div class="campo"><label for="cj-nombre">Nombre</label><input class="entrada" id="cj-nombre" name="nombre" value="${caja.nombre}" required maxlength="40"></div>
      <label class="interruptor"><input type="checkbox" name="activa" ${caja.activa !== false ? 'checked' : ''}><span class="pista"></span>
        <span class="texto"><strong>Caja activa</strong><span>Disponible en la app de Caja</span></span></label></form>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button><button type="submit" form="form-caja" class="btn btn-pri">Guardar</button>`,
  });
  m.el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    conCarga(m.el.querySelector('.btn-pri'), async () => { await guardarCaja(caja.id, { nombre: e.target.nombre.value, activa: e.target.activa.checked }); aviso('Caja actualizada'); m.cerrar(); });
  });
}

/** Detalle de un turno: corte parcial (abierto) o corte final (cerrado). */
export async function abrirCorte(turnoId, alCambiarTurno = null) {
  const m = abrirModal({ titulo: 'Corte de caja', ancho: 'g', cuerpo: cargando('Calculando corte…') });
  let turno; let ventas;
  try { [turno, ventas] = await Promise.all([obtenerTurno(turnoId), ventasDeTurno(turnoId)]); } catch (e) { avisarError(e); m.cerrar(); return; }
  if (!turno) { aviso('No se encontró el turno.', 'error'); m.cerrar(); return; }
  const r = resumirTurno(turno, ventas);
  const cerrado = turno.estado === 'cerrado';
  const fila = (a, b, clase = '') => html`<div class="${clase}"><span>${a}</span><span class="num">${b}</span></div>`;
  m.cerrar();
  const d = abrirModal({
    titulo: `${cerrado ? 'Corte' : 'Corte parcial'} · ${turno.caja_nombre}`, ancho: 'g',
    cuerpo: html`
      <div class="datos-pares mb-3">
        <div><span>Apertura</span><strong>${fechaHora(turno.abierto, zona())}</strong></div>
        <div><span>Abrió</span><strong>${turno.abierto_por?.nombre || '—'}</strong></div>
        <div><span>Cierre</span><strong>${cerrado ? fechaHora(turno.cerrado, zona()) : 'Turno abierto'}</strong></div>
        <div><span>Cerró</span><strong>${turno.cerrado_por?.nombre || '—'}</strong></div>
      </div>
      <div class="rejilla rejilla-2">
        <div>
          <div class="etiqueta">Ventas del turno</div>
          <div class="totales" style="border:0;padding-top:6px">
            ${fila('Transacciones', r.transacciones)}
            ${Object.entries(r.por_metodo).filter(([, v]) => v).map(([k, v]) => fila(METODOS[k] || k, dinero(v)))}
            ${r.devoluciones ? fila('Devoluciones (ya restadas)', dinero(r.devoluciones), 'negativo') : ''}
            ${fila('Total vendido', dinero(r.total), 'gran-total')}
          </div>
        </div>
        <div>
          <div class="etiqueta">Efectivo en caja</div>
          <div class="totales" style="border:0;padding-top:6px">
            ${fila('Fondo inicial', dinero(turno.fondo_inicial))}
            ${fila('+ Ventas en efectivo', dinero(r.por_metodo.efectivo || 0))}
            ${fila('+ Entradas', dinero(r.entradas))}
            ${fila('− Salidas', dinero(r.salidas))}
            ${fila('Efectivo esperado', dinero(r.efectivo_esperado), 'gran-total')}
            ${cerrado ? fila('Efectivo contado', dinero(turno.efectivo_contado)) : ''}
            ${cerrado ? fila(turno.diferencia === 0 ? 'Diferencia' : turno.diferencia > 0 ? 'Sobrante' : 'Faltante', dinero(Math.abs(turno.diferencia)), turno.diferencia < 0 ? 'negativo fuerte' : turno.diferencia > 0 ? 'positivo fuerte' : 'fuerte') : ''}
          </div>
        </div>
      </div>
      ${(turno.movimientos || []).length ? html`<div class="form-seccion">Entradas y salidas de efectivo</div>
        ${turno.movimientos.map((mv) => html`<div class="fila-entre chico" style="padding:5px 0"><span>${mv.tipo === 'entrada' ? '+' : '−'} ${mv.motivo} <span class="texto-3">· ${mv.quien || ''} · ${fechaHora(mv.fecha, zona(), { soloHora: true })}</span></span><strong class="num">${dinero(mv.monto)}</strong></div>`)}` : ''}
      ${turno.notas ? html`<p class="chico texto-2 mt-2">Notas: ${turno.notas}</p>` : ''}
      <div class="form-seccion">Transacciones (${ventas.length})</div>
      ${ventas.length ? html`<div class="tabla-caja" style="max-height:240px;border:1px solid var(--linea)"><table class="tabla tabla-compacta"><tbody>
        ${ventas.map((v) => html`<tr class="clic" data-venta="${v.id}"><td class="fuerte nowrap">${v.folio}</td><td class="num">${fechaHora(v.fecha, zona(), { soloHora: true })}</td><td>${v.empleado_nombre}</td><td>${insigniaVenta(v)}</td><td class="der num fuerte ${v.total < 0 ? 'negativo' : ''}">${dinero(v.total)}</td></tr>`)}
      </tbody></table></div>` : html`<p class="texto-3 chico">Sin ventas en este turno.</p>`}`,
    pie: html`
      ${cerrado ? '' : html`<button type="button" class="btn btn-peligro-suave izq" data-cerrar-turno>${ico('lock', 16)} Cerrar turno desde aquí</button>`}
      <button type="button" class="btn btn-sec" data-imprimir>${ico('printer', 16)} Imprimir corte</button>
      <button type="button" class="btn btn-pri" data-cerrar>Cerrar</button>`,
  });
  d.el.querySelector('[data-imprimir]').addEventListener('click', () => imprimir(htmlCorte(turno, r)));
  d.el.addEventListener('click', (e) => {
    const f = e.target.closest('[data-venta]');
    const v = f && ventas.find((x) => x.id === f.dataset.venta);
    if (v) abrirDetalleVenta(v);
  });
  d.el.querySelector('[data-cerrar-turno]')?.addEventListener('click', async () => {
    const texto = await pedirTexto({ titulo: 'Cerrar turno', etiqueta: `Efectivo contado en la caja (esperado ${dinero(r.efectivo_esperado)})`, marcador: '0.00', textoSi: 'Continuar' });
    const contado = aCentavos(texto);
    if (texto == null) return;
    if (contado == null || contado < 0) { aviso('Escriba una cantidad válida.', 'alerta'); return; }
    const dif = contado - r.efectivo_esperado;
    if (!(await confirmar({ titulo: '¿Cerrar el turno?', mensaje: `Contado ${dinero(contado)} · ${dif === 0 ? 'sin diferencia' : `${dif > 0 ? 'sobrante' : 'faltante'} de ${dinero(Math.abs(dif))}`}. Esta acción no se puede deshacer.`, textoSi: 'Cerrar turno', peligro: true }))) return;
    try { await cerrarTurno(turno, { contado, ventas, notas: 'Cerrado desde el Backoffice' }); aviso('Turno cerrado'); d.cerrar(); alCambiarTurno?.(); } catch (err) { avisarError(err); }
  });
}
