// Cobro de un ticket: efectivo, débito, crédito o pago mixto.
import { html, ico, abrirModal, aviso, avisarError, pitido } from '../compartido/ui.js';
import { estado, crearVenta } from '../compartido/datos.js';
import { dinero, resolverPagos, sugerenciasEfectivo, aCentavos, aCampo, METODOS } from '../compartido/calculos.js';
import { imprimirRecibo } from '../compartido/recibo.js';
import { S, totales, lineasParaVenta, tecladoMonto, teclaFisica } from './estado-caja.js';

const ICONO_METODO = { efectivo: 'banknote', debito: 'credit-card', credito: 'credit-card', mixto: 'wallet' };

export function abrirCobro() {
  if (!S.ticket.lineas.length) { aviso('Agregue artículos al ticket.', 'alerta'); return; }
  const t = totales();
  const total = t.total;
  const redondear = estado.config.redondeo_efectivo !== false;
  let modo = 'efectivo';
  let recibido = null;                                   // efectivo recibido (centavos)
  const mixto = { efectivo: '', debito: '', credito: '' }; // textos de los campos
  let teclado = null;

  const m = abrirModal({
    titulo: 'Cobrar', ancho: 'g', clase: 'modal-cobro',
    cuerpo: html`
      <div class="cobro-total">
        <span>Total a cobrar</span>
        <strong class="num" data-total>${dinero(total)}</strong>
        <small data-nota-total>${t.articulos} artículo${t.articulos === 1 ? '' : 's'}</small>
      </div>
      <div class="segmento segmento-bloque cobro-modos" data-modos>
        ${['efectivo', 'debito', 'credito', 'mixto'].map((k) => html`
          <button type="button" data-modo="${k}">${ico(ICONO_METODO[k], 18)} ${k === 'mixto' ? 'Mixto' : METODOS[k]}</button>`)}
      </div>

      <div class="cobro-panel" data-panel="efectivo">
        <div class="cobro-izq">
          <div class="cobro-recibido"><span>Recibido</span><strong class="num" data-recibido>—</strong></div>
          <div class="cobro-sugerencias" data-sugerencias></div>
          <div class="cobro-resultado" data-resultado></div>
        </div>
        <div data-teclado></div>
      </div>

      <div class="cobro-panel cobro-tarjeta" data-panel="tarjeta" hidden>
        <div class="cobro-tarjeta-ico">${ico('credit-card', 34)}</div>
        <h3 data-tarjeta-titulo></h3>
        <p class="texto-2">Cobre el importe en la terminal bancaria y confirme cuando el pago sea aprobado.</p>
      </div>

      <div class="cobro-panel cobro-mixto" data-panel="mixto" hidden>
        <div class="col" style="gap:12px">
          ${['debito', 'credito', 'efectivo'].map((k) => html`
            <div class="mixto-fila">
              <label for="mx-${k}">${ico(ICONO_METODO[k], 18)} ${METODOS[k]}</label>
              <div class="con-prefijo dinero crece"><span class="prefijo">$</span>
                <input class="entrada entrada-dinero" id="mx-${k}" data-mixto="${k}" inputmode="decimal" placeholder="0.00" autocomplete="off"></div>
              <button type="button" class="btn btn-sec btn-ch" data-resto="${k}">Resto</button>
            </div>`)}
        </div>
        <div class="cobro-resultado" data-resultado-mixto></div>
      </div>`,
    pie: html`
      <button type="button" class="btn btn-sec btn-g" data-cerrar>Cancelar</button>
      <button type="button" class="btn btn-pri btn-g cobro-confirmar" data-confirmar disabled>${ico('check', 20)} Confirmar cobro</button>`,
    alCerrar: () => document.removeEventListener('keydown', alTeclear, true),
  });
  const $ = (sel) => m.el.querySelector(sel);

  const pagosActuales = () => {
    if (modo === 'efectivo') return recibido ? [{ metodo: 'efectivo', monto: recibido }] : [];
    if (modo === 'debito' || modo === 'credito') return [{ metodo: modo, monto: total }];
    return Object.entries(mixto).map(([metodo, txt]) => ({ metodo, monto: aCentavos(txt) || 0 })).filter((p) => p.monto > 0);
  };
  const resolver = (pagos) => resolverPagos(total, pagos, { redondeoEfectivo: redondear });

  const cajaResultado = (r, sinPago) => {
    if (sinPago) return html`<div class="res res-neutro"><span>Capture el importe recibido</span></div>`;
    if (r.sobraTarjeta) return html`<div class="res res-falta"><span>La tarjeta supera el total</span><strong class="num">${dinero(r.pagado - r.aCobrar)}</strong></div>`;
    if (r.falta > 0) return html`<div class="res res-falta"><span>Falta</span><strong class="num">${dinero(r.falta)}</strong></div>`;
    return html`<div class="res res-cambio"><span>${r.cambio > 0 ? 'Cambio' : 'Pago exacto'}</span><strong class="num">${dinero(r.cambio)}</strong></div>`;
  };

  const pintar = () => {
    m.el.querySelectorAll('[data-modo]').forEach((b) => b.classList.toggle('activo', b.dataset.modo === modo));
    $('[data-panel="efectivo"]').hidden = modo !== 'efectivo';
    $('[data-panel="tarjeta"]').hidden = !(modo === 'debito' || modo === 'credito');
    $('[data-panel="mixto"]').hidden = modo !== 'mixto';

    const pagos = pagosActuales();
    // En efectivo se muestra desde el inicio el total ya redondeado a 5¢.
    const r = resolver(modo === 'efectivo' && !pagos.length ? [{ metodo: 'efectivo', monto: total }] : pagos);
    $('[data-total]').textContent = dinero(r.aCobrar);
    $('[data-nota-total]').textContent = r.redondeo
      ? `Incluye redondeo de efectivo de ${dinero(r.redondeo)} (total exacto ${dinero(total)})`
      : `${t.articulos} artículo${t.articulos === 1 ? '' : 's'}`;

    let listo;
    if (modo === 'efectivo') {
      $('[data-recibido]').textContent = recibido == null ? '—' : dinero(recibido);
      const real = resolver(pagos);
      $('[data-resultado]').innerHTML = cajaResultado(real, !pagos.length && total > 0).toString();
      $('[data-sugerencias]').innerHTML = html`${sugerenciasEfectivo(r.aCobrar).map((v, i) => html`
        <button type="button" class="chip ${recibido === v ? 'activo' : ''}" data-sug="${v}">${i === 0 ? 'Exacto · ' : ''}${dinero(v)}</button>`)}`.toString();
      listo = total === 0 || (pagos.length > 0 && real.falta === 0);
    } else if (modo === 'mixto') {
      $('[data-resultado-mixto]').innerHTML = cajaResultado(r, !pagos.length && total > 0).toString();
      listo = total === 0 || (pagos.length > 0 && r.falta === 0 && !r.sobraTarjeta);
    } else {
      $('[data-tarjeta-titulo]').textContent = `Cobre ${dinero(total)} con ${METODOS[modo].toLowerCase()}`;
      listo = true;
    }
    $('[data-confirmar]').disabled = !listo;
  };

  teclado = tecladoMonto($('[data-teclado]'), { alCambiar: (c) => { recibido = c; pintar(); } });

  m.el.addEventListener('click', (e) => {
    const bModo = e.target.closest('[data-modo]');
    const bSug = e.target.closest('[data-sug]');
    const bResto = e.target.closest('[data-resto]');
    if (bModo) { modo = bModo.dataset.modo; pintar(); if (modo === 'mixto') $('#mx-debito').focus(); }
    else if (bSug) teclado.fijar(Number(bSug.dataset.sug));
    else if (bResto) {
      const k = bResto.dataset.resto;
      const otros = Object.entries(mixto).filter(([mk]) => mk !== k).map(([metodo, txt]) => ({ metodo, monto: aCentavos(txt) || 0 })).filter((p) => p.monto > 0);
      // Lo que falta, considerando el redondeo si este método (u otro) es efectivo.
      const r = resolver([...otros, { metodo: k, monto: 1 }]);
      const faltaba = otros.length ? resolver(otros).falta : total;
      const resto = r.falta > 0 ? r.falta + 1 : (faltaba > 0 ? 1 : 0);
      mixto[k] = resto ? aCampo(resto) : '';
      $(`[data-mixto="${k}"]`).value = mixto[k];
      pintar();
    }
  });
  m.el.addEventListener('input', (e) => {
    const campo = e.target.closest('[data-mixto]');
    if (campo) { mixto[campo.dataset.mixto] = campo.value; pintar(); }
  });

  const confirmar = () => {
    const boton = $('[data-confirmar]');
    if (boton.disabled) return;
    boton.disabled = true;
    try {
      const { venta, sincronizada } = crearVenta({
        lineas: lineasParaVenta(), descuentoGlobal: S.ticket.descuentoGlobal, pagos: pagosActuales(),
        turno: S.turno || { id: S.caja.turno_id }, caja: S.caja, empleado: S.empleado, nota: S.ticket.nota,
      });
      sincronizada.catch((err) => {
        console.error(err);
        aviso(`La venta ${venta.folio} no se pudo sincronizar. Avise al gerente.`, 'error', 8000);
      });
      pitido(1320, 120);
      S.acciones.ticketCobrado?.();
      m.cerrar();
      mostrarExito(venta);
      if (estado.config.recibo_auto !== false) imprimirRecibo(venta);
    } catch (err) { avisarError(err); boton.disabled = false; }
  };
  $('[data-confirmar]').addEventListener('click', confirmar);

  function alTeclear(e) {
    if (!document.contains(m.el)) return;
    if (e.key === 'Enter') { e.preventDefault(); confirmar(); return; }
    if (modo !== 'efectivo' || e.target.closest?.('input')) return;
    const k = teclaFisica(e);
    if (k) { e.preventDefault(); teclado.tecla(k); }
  }
  document.addEventListener('keydown', alTeclear, true);
  pintar();
}

function mostrarExito(venta) {
  const pagoTexto = [...new Set(venta.pagos.map((p) => METODOS[p.metodo] || p.metodo))].join(' + ') || 'Sin cobro';
  const conCambio = venta.cambio > 0;
  const m = abrirModal({
    titulo: 'Venta registrada', ancho: 'ch', clase: 'modal-exito',
    cuerpo: html`
      <div class="exito">
        <div class="exito-ico">${ico('check', 38)}</div>
        ${conCambio
          ? html`<span class="exito-etq">Entregue de cambio</span><strong class="exito-cambio num">${dinero(venta.cambio)}</strong>`
          : html`<span class="exito-etq">Cobrado</span><strong class="exito-cambio num">${dinero(venta.total_cobrado)}</strong>`}
        <div class="datos-pares exito-datos">
          <div><span>Folio</span><strong>${venta.folio}</strong></div>
          <div><span>Total</span><strong class="num">${dinero(venta.total_cobrado)}</strong></div>
          <div><span>Pago</span><strong>${pagoTexto}</strong></div>
        </div>
      </div>`,
    pie: html`
      <button type="button" class="btn btn-sec btn-g" data-recibo>${ico('printer', 18)} Imprimir recibo</button>
      <button type="button" class="btn btn-pri btn-g" data-cerrar autofocus>Nueva venta</button>`,
    alCerrar: () => { document.removeEventListener('keydown', alEnter, true); S.acciones.enfocarBusqueda?.(); },
  });
  m.el.querySelector('[data-recibo]').addEventListener('click', () => imprimirRecibo(venta));
  function alEnter(e) { if (e.key === 'Enter' && !e.target.closest?.('[data-recibo]')) { e.preventDefault(); m.cerrar(); } }
  document.addEventListener('keydown', alEnter, true);
}
