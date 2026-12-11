// Estado en memoria de la Caja y utilidades que comparten sus módulos.
import { html, ico } from '../compartido/ui.js';
import { tasaBp } from '../compartido/datos.js';
import { calcularTicket, aCentavos, dinero } from '../compartido/calculos.js';

export const nuevoTicket = () => ({ lineas: [], descuentoGlobal: null, nota: '' });

export const S = {
  caja: null,          // caja asignada a este dispositivo
  empleado: null,      // quien atiende (identificado con PIN)
  turno: null,         // turno abierto de la caja (en vivo)
  ventasTurno: [],     // ventas y devoluciones del turno (en vivo)
  ticket: nuevoTicket(),
  busqueda: '',
  categoria: '',
  acciones: {},        // funciones que main.js expone a los demás módulos
};

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
export const esGerenteActor = () => S.empleado?.rol === 'gerente';

/** Descuento de una línea en centavos (a partir de su tipo y valor). */
export function descuentoLinea(l) {
  const bruto = l.precio * l.cantidad;
  if (!l.descTipo || !l.descValor) return 0;
  const d = l.descTipo === 'porcentaje' ? Math.round((bruto * Math.min(100, l.descValor)) / 100) : Math.round(l.descValor);
  return Math.max(0, Math.min(bruto, d));
}

/** Líneas en el formato que esperan calcularTicket y crearVenta. */
export function lineasParaVenta(ticket = S.ticket) {
  return ticket.lineas.map((l) => ({
    producto_id: l.producto_id || null, nombre: l.nombre, detalle: l.detalle || '', cantidad: l.cantidad, precio: l.precio,
    descuento: descuentoLinea(l), gravable: l.gravable !== false, incluye_impuesto: !!l.incluye_impuesto,
  }));
}

export function totales(ticket = S.ticket) {
  return calcularTicket(lineasParaVenta(ticket), { tasaBp: tasaBp(), descuentoGlobal: ticket.descuentoGlobal });
}

// ── Tickets en espera y respaldo del ticket actual (localStorage) ───────────

const leer = (clave, defecto) => { try { return JSON.parse(localStorage.getItem(clave)) ?? defecto; } catch { return defecto; } };
const escribir = (clave, valor) => { try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin espacio */ } };

export const enEspera = () => (S.caja ? leer(`rs_espera_${S.caja.id}`, []) : []);
export const guardarEspera = (lista) => { if (S.caja) escribir(`rs_espera_${S.caja.id}`, lista); };
export const respaldarTicket = () => { if (S.caja) escribir(`rs_ticket_${S.caja.id}`, S.ticket); };
export function recuperarTicket() {
  const t = S.caja ? leer(`rs_ticket_${S.caja.id}`, null) : null;
  return t && Array.isArray(t.lineas) ? { ...nuevoTicket(), ...t } : nuevoTicket();
}

// ── Teclado numérico para montos ────────────────────────────────────────────

/**
 * Dibuja un teclado de montos dentro de `el`.
 * Devuelve { centavos(), texto(), fijar(centavos), tecla(k), limpiar() }.
 * alCambiar(centavos | null) se llama en cada pulsación.
 */
export function tecladoMonto(el, { alCambiar = () => {}, inicial = null } = {}) {
  let texto = inicial != null ? (inicial / 100).toFixed(2) : '';
  let fresco = inicial != null; // el siguiente dígito reemplaza el valor sugerido
  el.classList.add('teclado');
  el.innerHTML = html`
    ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => html`<button type="button" data-k="${n}">${n}</button>`)}
    <button type="button" data-k=".">.</button>
    <button type="button" data-k="0">0</button>
    <button type="button" class="tecla-accion" data-k="borrar" aria-label="Borrar">${ico('delete', 22)}</button>`.toString();
  const centavos = () => (texto === '' ? null : aCentavos(texto));
  const tecla = (k) => {
    if (k === 'borrar') { texto = fresco ? '' : texto.slice(0, -1); }
    else if (k === '.') {
      if (fresco) texto = '';
      if (!texto.includes('.')) texto = (texto || '0') + '.';
    } else if (/^\d$/.test(k)) {
      if (fresco) texto = '';
      const [ent, dec] = texto.split('.');
      if (dec !== undefined) { if (dec.length >= 2) return; }
      else if (ent.length >= 6) return;
      texto = texto === '0' ? k : texto + k;
    } else return;
    fresco = false;
    alCambiar(centavos());
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) tecla(b.dataset.k); });
  return {
    centavos, tecla,
    texto: () => texto,
    fijar: (c) => { texto = c == null ? '' : (c / 100).toFixed(2); fresco = true; alCambiar(centavos()); },
    limpiar: () => { texto = ''; fresco = false; alCambiar(null); },
  };
}

/** Traduce una tecla física a una tecla del teclado de montos (o null). */
export function teclaFisica(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (/^\d$/.test(e.key)) return e.key;
  if (e.key === '.' || e.key === ',') return '.';
  if (e.key === 'Backspace') return 'borrar';
  return null;
}

export const montoTexto = (c) => (c == null ? dinero(0) : dinero(c));
