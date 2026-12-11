// Piezas compartidas entre las vistas del Backoffice.
import { html, ico } from '../../compartido/ui.js';
import { zona } from '../../compartido/datos.js';
import { dinero, haceCuanto, rangoPredefinido, diaCorto } from '../../compartido/calculos.js';

export const kpi = ({ nombre, valor, nota = '', icono = null, heroe = false }) => html`
  <div class="tarjeta kpi ${heroe ? 'kpi-heroe' : ''}">
    <div class="fila-entre"><div class="kpi-nombre">${nombre}</div>${icono ? html`<div class="kpi-ico">${ico(icono, 17)}</div>` : ''}</div>
    <div class="kpi-valor">${valor}</div>
    ${nota ? html`<div class="kpi-nota">${nota}</div>` : ''}
  </div>`;

/** Variación porcentual contra un periodo anterior, como insignia. */
export function delta(actual, anterior, etiqueta = 'vs. ayer') {
  if (!anterior) return actual ? html`<span>Sin ventas ${etiqueta.replace('vs. ', '')} para comparar</span>` : '';
  const p = ((actual - anterior) / Math.abs(anterior)) * 100;
  const sube = p >= 0;
  return html`<span class="delta ${sube ? 'delta-sube' : 'delta-baja'}">${ico(sube ? 'trending-up' : 'trending-down', 13)}${sube ? '+' : '−'}${Math.abs(p).toFixed(0)}%</span><span>${etiqueta}</span>`;
}

const ICONO_ACTIVIDAD = { venta: 'shopping-bag', devolucion: 'undo-2', turno: 'monitor', efectivo: 'banknote', stock: 'boxes', producto: 'tag', config: 'settings' };

export const itemActividad = (a, nuevo = false) => html`
  <div class="actividad-item ${nuevo ? 'nuevo' : ''}">
    <div class="actividad-ico t-${a.tipo}">${ico(ICONO_ACTIVIDAD[a.tipo] || 'info', 17)}</div>
    <div class="crece">
      <div class="msg">${a.mensaje}</div>
      <div class="meta">${[a.quien, a.caja, haceCuanto(a.fecha, zona())].filter(Boolean).join(' · ')}</div>
    </div>
    ${a.monto != null && ['venta', 'devolucion', 'efectivo'].includes(a.tipo) ? html`<div class="monto ${a.monto < 0 ? 'negativo' : ''}">${dinero(a.monto)}</div>` : ''}
  </div>`;

export const RANGOS = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7d', '7 días'], ['30d', '30 días'], ['mes', 'Este mes'], ['mes_pasado', 'Mes pasado'], ['otro', 'Personalizado']];

/**
 * Selector de periodo (atajos + fechas a la medida).
 * Devuelve { html, activar(raiz, alCambiar), valor() → { desde, hasta, clave } }.
 */
export function selectorRango(inicial = 'hoy') {
  let clave = inicial;
  let rango = rangoPredefinido(inicial, zona());
  const plantilla = html`
    <div class="segmento" data-rango>${RANGOS.map(([k, n]) => html`<button type="button" data-v="${k}" class="${k === clave ? 'activo' : ''}">${n}</button>`)}</div>
    <div class="rango-fechas" data-fechas hidden>
      <input type="date" class="entrada" data-desde value="${rango.desde}" aria-label="Desde">
      <span class="texto-3">a</span>
      <input type="date" class="entrada" data-hasta value="${rango.hasta}" aria-label="Hasta">
    </div>`;
  return {
    html: plantilla,
    valor: () => ({ ...rango, clave }),
    activar(raiz, alCambiar) {
      const seg = raiz.querySelector('[data-rango]'); const fechas = raiz.querySelector('[data-fechas]');
      const desde = raiz.querySelector('[data-desde]'); const hasta = raiz.querySelector('[data-hasta]');
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        clave = b.dataset.v;
        seg.querySelectorAll('button').forEach((x) => x.classList.toggle('activo', x === b));
        fechas.hidden = clave !== 'otro';
        if (clave !== 'otro') { rango = rangoPredefinido(clave, zona()); desde.value = rango.desde; hasta.value = rango.hasta; }
        alCambiar();
      });
      const aMano = () => {
        if (!desde.value || !hasta.value) return;
        rango = desde.value <= hasta.value ? { desde: desde.value, hasta: hasta.value } : { desde: hasta.value, hasta: desde.value };
        alCambiar();
      };
      desde.addEventListener('change', aMano); hasta.addEventListener('change', aMano);
    },
  };
}

export const textoRango = ({ desde, hasta }) => (desde === hasta ? diaCorto(desde, { diaSemana: true, anio: true }) : `${diaCorto(desde)} – ${diaCorto(hasta, { anio: true })}`);
