// Menú de la caja: ventas del turno, movimientos de efectivo, corte y cierre.
import { html, ico, abrirModal, aviso, avisarError, confirmar, conCarga, instalarApp, vacio, leerFormulario } from '../compartido/ui.js';
import { zona, movimientoEfectivo, cerrarTurno, buscarVentaPorFolio, salir } from '../compartido/datos.js';
import { dinero, fechaHora, resumirTurno, aCentavos, METODOS } from '../compartido/calculos.js';
import { abrirDetalleVenta, insigniaVenta, textoPagos, pedirPin } from '../compartido/componentes.js';
import { htmlCorte, imprimir } from '../compartido/recibo.js';
import { S, esGerenteActor } from './estado-caja.js';

const opcion = (accion, icono, titulo, sub, clase = '') => html`
  <button type="button" class="lista-item menu-item ${clase}" data-op="${accion}">
    <span class="menu-ico">${ico(icono, 20)}</span>
    <span class="crece"><span class="titulo">${titulo}</span><span class="sub" style="display:block">${sub}</span></span>
    ${ico('chevron-right', 18, 'texto-3')}
  </button>`;

export function abrirMenu() {
  const r = S.turno ? resumirTurno(S.turno, S.ventasTurno) : null;
  const m = abrirModal({
    titulo: S.caja.nombre, ancho: 'ch', clase: 'modal-menu',
    cuerpo: html`
      ${r ? html`
        <div class="menu-resumen">
          <div><span>Ventas del turno</span><strong class="num">${dinero(r.total)}</strong></div>
          <div><span>Transacciones</span><strong class="num">${r.transacciones}</strong></div>
          <div><span>Efectivo en caja</span><strong class="num">${dinero(r.efectivo_esperado)}</strong></div>
        </div>` : ''}
      <div class="lista menu-lista">
        ${opcion('ventas', 'receipt', 'Ventas del turno', 'Consultar, reimprimir o devolver')}
        ${opcion('efectivo', 'hand-coins', 'Entrada / salida de efectivo', 'Retiros, pagos y depósitos a la caja')}
        ${opcion('corte', 'clipboard-list', 'Corte y cierre de caja', 'Contar el efectivo y cerrar el turno')}
        ${opcion('cajero', 'users', 'Cambiar de cajero', `Atiende: ${S.empleado?.nombre || ''}`)}
        ${opcion('instalar', 'monitor-smartphone', 'Instalar aplicación', 'Tener la caja como app en este equipo')}
        ${opcion('cambiar-caja', 'monitor', 'Cambiar de caja', 'Asignar otra caja a este dispositivo')}
        ${opcion('salir', 'log-out', 'Cerrar sesión del dispositivo', 'Requiere PIN de gerente', 'menu-peligro')}
      </div>`,
  });
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-op]');
    if (!b) return;
    const op = b.dataset.op;
    m.cerrar();
    if (op === 'ventas') abrirVentasTurno();
    else if (op === 'efectivo') abrirEfectivo();
    else if (op === 'corte') abrirCorte();
    else if (op === 'cajero') S.acciones.bloquear();
    else if (op === 'instalar') instalarApp('la Caja');
    else if (op === 'cambiar-caja') S.acciones.cambiarCaja();
    else if (op === 'salir') {
      const gerente = esGerenteActor() ? S.empleado : await pedirPin({ titulo: 'Autorización de gerente', subtitulo: 'Para cerrar la sesión de este dispositivo.', soloGerente: true });
      if (!gerente) return;
      if (await confirmar({ titulo: '¿Cerrar sesión?', mensaje: 'Este dispositivo dejará de funcionar como caja hasta que alguien inicie sesión de nuevo.', textoSi: 'Cerrar sesión', peligro: true })) {
        await salir().catch(avisarError);
      }
    }
  });
}

// ── Ventas del turno ────────────────────────────────────────────────────────

export function abrirVentasTurno() {
  const opcionesDetalle = () => ({ contexto: { turno: S.turno || { id: S.caja.turno_id }, caja: S.caja }, autorizar: !esGerenteActor() });
  const filas = () => (S.ventasTurno.length
    ? html`<div class="lista">${S.ventasTurno.map((v) => html`
        <button type="button" class="lista-item" data-venta="${v.id}">
          <span class="crece">
            <span class="titulo num">${v.folio}</span>
            <span class="sub" style="display:block">${fechaHora(v.fecha, zona(), { soloHora: true })} · ${Math.abs(v.articulos || 0)} art. · ${textoPagos(v)}</span>
          </span>
          ${v.tipo === 'devolucion' || v.estado !== 'completada' ? insigniaVenta(v) : ''}
          <strong class="num ${v.total < 0 ? 'negativo' : ''}">${dinero(v.total_cobrado ?? v.total)}</strong>
        </button>`)}</div>`
    : vacio({ icono: 'receipt', titulo: 'Aún no hay ventas', texto: 'Las ventas de este turno aparecerán aquí.' }));
  const m = abrirModal({
    titulo: 'Ventas del turno', ancho: 'm',
    cuerpo: html`
      <form class="fila mb-2" data-folio>
        <div class="buscador"><span>${ico('search', 18)}</span>
          <input class="entrada" name="folio" placeholder="Buscar por folio (ej. V1-00012)" autocomplete="off" autocapitalize="characters"></div>
        <button class="btn btn-sec">Buscar</button>
      </form>
      <div class="tarjeta" data-lista>${filas()}</div>`,
    pie: html`<button type="button" class="btn btn-pri" data-cerrar>Cerrar</button>`,
  });
  const abrir = (v) => { m.cerrar(); abrirDetalleVenta(v, opcionesDetalle()); };
  m.el.querySelector('[data-lista]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-venta]');
    const v = b && S.ventasTurno.find((x) => x.id === b.dataset.venta);
    if (v) abrir(v);
  });
  m.el.querySelector('[data-folio]').addEventListener('submit', (e) => {
    e.preventDefault();
    const folio = e.target.folio.value.trim().toUpperCase();
    if (!folio) return;
    const local = S.ventasTurno.find((v) => v.folio === folio);
    if (local) { abrir(local); return; }
    conCarga(e.target.querySelector('button'), async () => {
      const v = await buscarVentaPorFolio(folio);
      if (v) abrir(v); else aviso(`No se encontró el folio ${folio}.`, 'alerta');
    });
  });
}

// ── Entrada / salida de efectivo ────────────────────────────────────────────

const MOTIVOS = { salida: ['Retiro a caja fuerte', 'Pago a proveedor', 'Gastos de la tienda'], entrada: ['Cambio (morralla)', 'Aumento de fondo'] };

export function abrirEfectivo() {
  if (!S.turno) { aviso('No hay un turno abierto.', 'alerta'); return; }
  let tipo = 'salida';
  const m = abrirModal({
    titulo: 'Movimiento de efectivo', ancho: 'ch',
    cuerpo: html`
      <form id="form-efectivo" class="col" style="gap:14px" autocomplete="off">
        <div class="segmento segmento-bloque" data-tipo>
          <button type="button" data-v="salida">${ico('arrow-up-from-line', 16)} Salida</button>
          <button type="button" data-v="entrada">${ico('arrow-down-to-line', 16)} Entrada</button>
        </div>
        <div class="campo"><label for="ef-monto">Monto</label>
          <div class="con-prefijo dinero"><span class="prefijo">$</span>
            <input class="entrada entrada-g entrada-dinero" id="ef-monto" name="monto" inputmode="decimal" required placeholder="0.00" autofocus></div></div>
        <div class="campo"><label for="ef-motivo">Motivo</label>
          <input class="entrada" id="ef-motivo" name="motivo" required maxlength="120" placeholder="¿Para qué es?">
          <div class="chips mt-1" data-motivos></div></div>
      </form>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button>
              <button type="submit" form="form-efectivo" class="btn btn-pri" data-guardar>Registrar</button>`,
  });
  const form = m.el.querySelector('form');
  const pintar = () => {
    m.el.querySelectorAll('[data-tipo] button').forEach((b) => b.classList.toggle('activo', b.dataset.v === tipo));
    m.el.querySelector('[data-motivos]').innerHTML = html`${MOTIVOS[tipo].map((t) => html`<button type="button" class="chip" data-motivo="${t}">${t}</button>`)}`.toString();
    m.el.querySelector('[data-guardar]').textContent = tipo === 'salida' ? 'Registrar salida' : 'Registrar entrada';
  };
  m.el.addEventListener('click', (e) => {
    const bt = e.target.closest('[data-tipo] button'); const bm = e.target.closest('[data-motivo]');
    if (bt) { tipo = bt.dataset.v; pintar(); }
    else if (bm) form.motivo.value = bm.dataset.motivo;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = leerFormulario(form);
    conCarga(m.el.querySelector('[data-guardar]'), async () => {
      const monto = aCentavos(d.monto);
      await movimientoEfectivo(S.turno, { tipo, monto, motivo: d.motivo });
      aviso(`${tipo === 'salida' ? 'Salida' : 'Entrada'} de ${dinero(monto)} registrada`);
      m.cerrar();
    });
  });
  pintar();
}

// ── Corte y cierre de caja ──────────────────────────────────────────────────

const DENOMINACIONES = [
  [10000, '$100'], [5000, '$50'], [2000, '$20'], [1000, '$10'], [500, '$5'],
  [200, '$2'], [100, '$1'], [25, '25¢'], [10, '10¢'], [5, '5¢'],
];

export function abrirCorte() {
  if (!S.turno) { aviso('No hay un turno abierto.', 'alerta'); return; }
  const turno = S.turno;
  const r = resumirTurno(turno, S.ventasTurno);
  const cuenta = Object.fromEntries(DENOMINACIONES.map(([v]) => [v, 0]));
  let manual = null; // total escrito a mano (centavos) — tiene prioridad sobre el conteo
  const fila = (a, b, clase = '') => html`<div class="${clase}"><span>${a}</span><span class="num">${b}</span></div>`;

  const m = abrirModal({
    titulo: `Corte de ${turno.caja_nombre}`, ancho: 'xg', clase: 'modal-corte',
    cuerpo: html`
      <div class="corte">
        <section>
          <div class="etiqueta mb-2">Resumen del turno</div>
          <div class="datos-pares mb-2">
            <div><span>Apertura</span><strong>${fechaHora(turno.abierto, zona())}</strong></div>
            <div><span>Abrió</span><strong>${turno.abierto_por?.nombre || '—'}</strong></div>
          </div>
          <div class="totales corte-totales">
            ${fila('Ventas (transacciones)', r.transacciones)}
            ${fila('Total vendido', dinero(r.total), 'fuerte')}
            ${Object.entries(r.por_metodo).filter(([, v]) => v).map(([k, v]) => fila(`· ${METODOS[k] || k}`, dinero(v)))}
            ${r.devoluciones ? fila('Devoluciones incluidas', dinero(r.devoluciones), 'negativo') : ''}
          </div>
          <div class="totales corte-totales">
            ${fila('Fondo inicial', dinero(turno.fondo_inicial))}
            ${fila('+ Cobros en efectivo', dinero(r.por_metodo.efectivo || 0))}
            ${fila('+ Entradas de efectivo', dinero(r.entradas))}
            ${fila('− Salidas de efectivo', dinero(r.salidas))}
            <div class="gran-total"><span>Efectivo esperado</span><span class="num">${dinero(r.efectivo_esperado)}</span></div>
          </div>
        </section>
        <section>
          <div class="fila-entre mb-2"><span class="etiqueta">Conteo de efectivo</span>
            <button type="button" class="enlace chico" data-limpiar>Limpiar</button></div>
          <div class="denominaciones">
            ${DENOMINACIONES.map(([v, nombre]) => html`
              <label class="denominacion"><span>${nombre}</span>
                <input class="entrada num" inputmode="numeric" pattern="[0-9]*" data-den="${v}" placeholder="0" autocomplete="off"></label>`)}
          </div>
          <div class="campo mt-2"><label for="ct-total">O escriba el total contado</label>
            <div class="con-prefijo dinero"><span class="prefijo">$</span>
              <input class="entrada entrada-g entrada-dinero" id="ct-total" inputmode="decimal" placeholder="0.00" autocomplete="off"></div></div>
          <div class="corte-diferencia" data-diferencia></div>
          <div class="campo mt-2"><label for="ct-notas">Notas <span class="texto-3">(opcional)</span></label>
            <input class="entrada" id="ct-notas" maxlength="300" placeholder="Observaciones del turno"></div>
        </section>
      </div>`,
    pie: html`
      <button type="button" class="btn btn-sec izq" data-parcial>${ico('printer', 16)} Imprimir corte parcial</button>
      <button type="button" class="btn btn-sec" data-cerrar>Seguir vendiendo</button>
      <button type="button" class="btn btn-pri" data-cerrar-caja>${ico('lock', 16)} Cerrar caja</button>`,
  });
  const $ = (s) => m.el.querySelector(s);
  const contado = () => (manual != null ? manual : DENOMINACIONES.reduce((s, [v]) => s + v * (cuenta[v] || 0), 0));
  const hayConteo = () => manual != null || Object.values(cuenta).some((n) => n > 0);
  const pintar = () => {
    const c = contado(); const dif = c - r.efectivo_esperado;
    const tono = !hayConteo() ? 'neutro' : dif === 0 ? 'ok' : dif > 0 ? 'sobra' : 'falta';
    const texto = !hayConteo() ? 'Cuente el efectivo de la caja' : dif === 0 ? 'Caja cuadrada' : dif > 0 ? 'Sobrante' : 'Faltante';
    $('[data-diferencia]').className = `corte-diferencia dif-${tono}`;
    $('[data-diferencia]').innerHTML = html`
      <div><span>Contado</span><strong class="num">${dinero(c)}</strong></div>
      <div><span>${texto}</span><strong class="num">${hayConteo() ? dinero(Math.abs(dif)) : '—'}</strong></div>`.toString();
  };
  m.el.addEventListener('input', (e) => {
    const den = e.target.closest('[data-den]');
    if (den) {
      cuenta[den.dataset.den] = Math.max(0, Math.round(Number(den.value) || 0));
      manual = null; $('#ct-total').value = '';
    } else if (e.target.id === 'ct-total') {
      manual = e.target.value.trim() === '' ? null : aCentavos(e.target.value);
    } else return;
    pintar();
  });
  $('[data-limpiar]').addEventListener('click', () => {
    m.el.querySelectorAll('[data-den]').forEach((i) => { i.value = ''; });
    DENOMINACIONES.forEach(([v]) => { cuenta[v] = 0; });
    manual = null; $('#ct-total').value = ''; pintar();
  });
  $('[data-parcial]').addEventListener('click', () => imprimir(htmlCorte(turno, r)));
  $('[data-cerrar-caja]').addEventListener('click', async (e) => {
    const boton = e.currentTarget;
    if (!hayConteo()) { aviso('Capture el efectivo contado antes de cerrar.', 'alerta'); return; }
    if (S.ticket.lineas.length) { aviso('Hay un ticket sin cobrar. Cóbrelo, póngalo en espera o cancélelo antes de cerrar.', 'alerta', 5000); return; }
    const c = contado(); const dif = c - r.efectivo_esperado;
    const si = await confirmar({
      titulo: '¿Cerrar la caja?', textoSi: 'Cerrar caja', peligro: dif !== 0,
      mensaje: dif === 0
        ? `Contó ${dinero(c)} y la caja cuadra. El turno quedará cerrado.`
        : `Contó ${dinero(c)}: hay un ${dif > 0 ? 'sobrante' : 'faltante'} de ${dinero(Math.abs(dif))}. El turno quedará cerrado y ya no se podrá modificar.`,
    });
    if (!si) return;
    await conCarga(boton, async () => {
      const desglose = manual != null ? null : Object.fromEntries(Object.entries(cuenta).filter(([, n]) => n > 0));
      const ventas = S.ventasTurno.slice();
      const cerrado = await cerrarTurno(turno, { contado: c, notas: $('#ct-notas').value, ventas, desglose });
      m.cerrar();
      S.acciones.turnoCerrado?.();
      mostrarCorteCerrado(cerrado, resumirTurno(cerrado, ventas));
    });
  });
  pintar();
}

function mostrarCorteCerrado(turno, r) {
  const dif = turno.diferencia;
  const m = abrirModal({
    titulo: 'Caja cerrada', ancho: 'ch', clase: 'modal-exito',
    cuerpo: html`
      <div class="exito">
        <div class="exito-ico ${dif === 0 ? '' : 'exito-alerta'}">${ico(dif === 0 ? 'check' : 'triangle-alert', 36)}</div>
        <span class="exito-etq">${dif === 0 ? 'La caja cuadró' : dif > 0 ? 'Sobrante' : 'Faltante'}</span>
        <strong class="exito-cambio num">${dif === 0 ? dinero(turno.efectivo_contado) : dinero(Math.abs(dif))}</strong>
        <div class="datos-pares exito-datos">
          <div><span>Vendido</span><strong class="num">${dinero(r.total)}</strong></div>
          <div><span>Esperado</span><strong class="num">${dinero(turno.efectivo_esperado)}</strong></div>
          <div><span>Contado</span><strong class="num">${dinero(turno.efectivo_contado)}</strong></div>
        </div>
      </div>`,
    pie: html`
      <button type="button" class="btn btn-sec btn-g" data-imprimir>${ico('printer', 18)} Imprimir corte</button>
      <button type="button" class="btn btn-pri btn-g" data-cerrar autofocus>Terminar</button>`,
  });
  m.el.querySelector('[data-imprimir]').addEventListener('click', () => imprimir(htmlCorte(turno, r)));
}
