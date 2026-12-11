// Utilidades de interfaz compartidas: plantillas seguras, modales, avisos, formularios.
import { iconoSvg } from './iconos.js';
import { traducirErrorAuth } from './datos.js';

// ── Plantillas HTML con escape automático ───────────────────────────────────

class Seguro {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
const MAPA = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => MAPA[c]);
/** Marca un texto como HTML de confianza (no se escapa). Úselo solo con contenido propio. */
export const crudo = (s) => new Seguro(String(s ?? ''));
function valor(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Seguro) return v.s;
  if (Array.isArray(v)) return v.map(valor).join('');
  return esc(v);
}
/** html`<b>${texto}</b>` — todo lo interpolado se escapa salvo otros html`` o crudo(). */
export function html(partes, ...valores) {
  let s = partes[0];
  valores.forEach((v, i) => { s += valor(v) + partes[i + 1]; });
  return new Seguro(s);
}
export const ico = (nombre, tam = 20, clase = '') => new Seguro(iconoSvg(nombre, tam, clase));
export function montar(el, plantilla) { el.innerHTML = valor(plantilla); return el; }
export function crear(plantilla) {
  const t = document.createElement('template');
  t.innerHTML = valor(plantilla).trim();
  return t.content.firstElementChild;
}

// ── Eventos ─────────────────────────────────────────────────────────────────

/** Delegación: escucha `evento` en `raiz` para elementos que cumplan `selector`. */
export function delegar(raiz, evento, selector, fn) {
  raiz.addEventListener(evento, (e) => {
    const el = e.target.closest(selector);
    if (el && raiz.contains(el)) fn(e, el);
  });
}
export function debounce(fn, espera = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), espera); };
}

// ── Avisos (toasts) ─────────────────────────────────────────────────────────

let zonaAvisos;
/** tipo: 'ok' | 'error' | 'info' | 'alerta' */
export function aviso(mensaje, tipo = 'ok', ms = 3200) {
  if (!zonaAvisos) {
    zonaAvisos = crear(html`<div class="avisos" role="status" aria-live="polite"></div>`);
    document.body.appendChild(zonaAvisos);
  }
  const iconos = { ok: 'circle-check', error: 'circle-x', info: 'info', alerta: 'triangle-alert' };
  const el = crear(html`<div class="aviso aviso-${tipo}">${ico(iconos[tipo] || 'info', 18)}<span>${mensaje}</span></div>`);
  zonaAvisos.appendChild(el);
  const quitar = () => { el.classList.add('saliendo'); setTimeout(() => el.remove(), 220); };
  setTimeout(quitar, tipo === 'error' ? ms + 2000 : ms);
  el.addEventListener('click', quitar);
}
export function avisarError(e) {
  console.error(e);
  aviso(traducirErrorAuth(e), 'error');
}

// ── Modales ─────────────────────────────────────────────────────────────────

const pila = [];
/**
 * Abre un modal. opciones: { titulo, cuerpo, pie, ancho: 'ch'|'m'|'g'|'xg', clase, alCerrar, cerrable }
 * En pantallas pequeñas se muestra como hoja inferior.
 */
export function abrirModal({ titulo = '', cuerpo = '', pie = null, ancho = 'm', clase = '', alCerrar = null, cerrable = true }) {
  const fondo = crear(html`
    <div class="modal-fondo ${clase}">
      <div class="modal modal-${ancho}" role="dialog" aria-modal="true" aria-label="${titulo}">
        <header class="modal-cab">
          <h2>${titulo}</h2>
          ${cerrable ? html`<button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x', 20)}</button>` : ''}
        </header>
        <div class="modal-cuerpo">${cuerpo}</div>
        ${pie ? html`<footer class="modal-pie">${pie}</footer>` : ''}
      </div>
    </div>`);
  const anterior = document.activeElement;
  let cerrado = false;
  const cerrar = (resultado) => {
    if (cerrado) return;
    cerrado = true;
    pila.splice(pila.indexOf(api), 1);
    fondo.classList.add('saliendo');
    setTimeout(() => fondo.remove(), 180);
    if (!pila.length) document.body.classList.remove('con-modal');
    if (anterior && document.contains(anterior)) anterior.focus?.();
    alCerrar?.(resultado);
  };
  const api = { el: fondo.querySelector('.modal'), fondo, cerrar, cerrable };
  fondo.addEventListener('mousedown', (e) => { if (e.target === fondo && cerrable) cerrar(); });
  fondo.addEventListener('click', (e) => { if (e.target.closest('[data-cerrar]')) cerrar(); });
  document.body.appendChild(fondo);
  document.body.classList.add('con-modal');
  pila.push(api);
  requestAnimationFrame(() => {
    const foco = fondo.querySelector('[autofocus]') || fondo.querySelector('.modal-cuerpo input:not([type=hidden]):not([type=checkbox]), .modal-cuerpo select, .modal-cuerpo textarea');
    if (foco && !matchMedia('(pointer: coarse)').matches) foco.focus();
  });
  return api;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pila.length) {
    const arriba = pila[pila.length - 1];
    if (arriba.cerrable) { e.preventDefault(); arriba.cerrar(); }
  }
});
export const hayModal = () => pila.length > 0;

/** Diálogo de confirmación. Devuelve una promesa con true/false. */
export function confirmar({ titulo = '¿Está seguro?', mensaje = '', textoSi = 'Confirmar', textoNo = 'Cancelar', peligro = false }) {
  return new Promise((resolver) => {
    let respuesta = false;
    const m = abrirModal({
      titulo, ancho: 'ch',
      cuerpo: html`<p class="texto-2">${mensaje}</p>`,
      pie: html`<button type="button" class="btn btn-sec" data-cerrar>${textoNo}</button>
                <button type="button" class="btn ${peligro ? 'btn-peligro' : 'btn-pri'}" data-si autofocus>${textoSi}</button>`,
      alCerrar: () => resolver(respuesta),
    });
    m.el.querySelector('[data-si]').addEventListener('click', () => { respuesta = true; m.cerrar(); });
  });
}

/** Pide un texto corto en un modal. Devuelve una promesa con el texto o null. */
export function pedirTexto({ titulo, etiqueta = '', valor = '', textoSi = 'Guardar', marcador = '' }) {
  return new Promise((resolver) => {
    let respuesta = null;
    const m = abrirModal({
      titulo, ancho: 'ch',
      cuerpo: html`<form id="form-texto" class="campo"><label for="pt-valor">${etiqueta}</label>
        <input class="entrada" id="pt-valor" name="valor" value="${valor}" placeholder="${marcador}" maxlength="120" autofocus autocomplete="off"></form>`,
      pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button>
                <button type="submit" form="form-texto" class="btn btn-pri">${textoSi}</button>`,
      alCerrar: () => resolver(respuesta),
    });
    m.el.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      respuesta = e.target.valor.value.trim() || null;
      m.cerrar();
    });
    setTimeout(() => m.el.querySelector('#pt-valor')?.focus(), 50);
  });
}

// ── Formularios ─────────────────────────────────────────────────────────────

/** Lee un formulario a objeto. Los checkbox devuelven booleanos. */
export function leerFormulario(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}

/** Ejecuta una acción asíncrona mostrando carga en el botón y avisando errores. */
export async function conCarga(boton, accion) {
  if (boton?.disabled) return undefined;
  boton?.classList.add('cargando');
  if (boton) boton.disabled = true;
  try { return await accion(); }
  catch (e) { avisarError(e); return undefined; }
  finally { if (boton) { boton.disabled = false; boton.classList.remove('cargando'); } }
}

export function descargar(nombre, contenido, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ── Sonido corto de confirmación (escáner, cobro) ───────────────────────────

let audio;
export function pitido(tono = 880, ms = 90) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(); const g = audio.createGain();
    o.frequency.value = tono; o.type = 'sine';
    g.gain.setValueAtTime(0.08, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + ms / 1000);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + ms / 1000);
  } catch { /* sin audio */ }
}

// ── Piezas de interfaz reutilizables ────────────────────────────────────────

export const cargando = (texto = 'Cargando…') => html`<div class="cargando-bloque"><span class="giro"></span><span>${texto}</span></div>`;

export const vacio = ({ icono = 'package', titulo, texto = '', accion = null }) => html`
  <div class="vacio">
    <div class="vacio-ico">${ico(icono, 28)}</div>
    <h3>${titulo}</h3>
    ${texto ? html`<p>${texto}</p>` : ''}
    ${accion || ''}
  </div>`;

/** Insignia de estado. tono: 'ok' | 'alerta' | 'peligro' | 'info' | 'neutro' | 'oro' */
export const insignia = (texto, tono = 'neutro', icono = null) => html`<span class="insignia insignia-${tono}">${icono ? ico(icono, 13) : ''}${texto}</span>`;

/** Iniciales para avatares y mosaicos sin foto. */
export function iniciales(nombre) {
  const p = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || '·';
}

/** Marca de la tienda (emblema + nombre). */
export const marca = ({ sub = '', clara = false, tam = 40 } = {}) => html`
  <div class="marca ${clara ? 'marca-clara' : ''}">
    <img src="/compartido/img/emblema.svg" width="${tam}" height="${tam}" alt="">
    <div><strong>Rancho Sofía</strong>${sub ? html`<span>${sub}</span>` : ''}</div>
  </div>`;

/** Registra el service worker (permite instalar la app y abrirla sin conexión). */
export function registrarSW() {
  const seguro = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator && seguro) navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('SW:', e));
}

// ── Instalación como app (PWA) ──────────────────────────────────────────────

let eventoInstalar = null;
const oyentesInstalar = new Set();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); eventoInstalar = e;
  oyentesInstalar.forEach((fn) => fn(true));
});
window.addEventListener('appinstalled', () => { eventoInstalar = null; oyentesInstalar.forEach((fn) => fn(false)); });

export const estaInstalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const puedeInstalar = () => !!eventoInstalar;
export function alPoderInstalar(fn) { oyentesInstalar.add(fn); return () => oyentesInstalar.delete(fn); }

/** Lanza la instalación; si el navegador no la ofrece, muestra instrucciones. */
export async function instalarApp(nombre = 'la aplicación') {
  if (eventoInstalar) {
    eventoInstalar.prompt();
    const { outcome } = await eventoInstalar.userChoice;
    if (outcome === 'accepted') eventoInstalar = null;
    return;
  }
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  abrirModal({
    titulo: `Instalar ${nombre}`, ancho: 'ch',
    cuerpo: esIOS
      ? html`<ol class="pasos">
          <li>Abra esta página en <strong>Safari</strong>.</li>
          <li>Toque el botón <strong>Compartir</strong> ${ico('share', 16)}.</li>
          <li>Elija <strong>“Agregar a inicio”</strong> y confirme.</li>
        </ol>`
      : html`<ol class="pasos">
          <li>Abra esta página en <strong>Chrome</strong> o <strong>Edge</strong>.</li>
          <li>Abra el menú ${ico('ellipsis-vertical', 16)} del navegador.</li>
          <li>Elija <strong>“Instalar aplicación”</strong> o <strong>“Agregar a pantalla principal”</strong>.</li>
        </ol>
        <p class="texto-3 mt-2">Si ya está instalada, ábrala desde el icono de Rancho Sofía en su dispositivo.</p>`,
    pie: html`<button type="button" class="btn btn-pri" data-cerrar>Entendido</button>`,
  });
}
