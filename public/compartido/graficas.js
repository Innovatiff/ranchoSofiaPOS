// Gráficas ligeras en SVG/HTML para el panel y los reportes.
// Una sola serie por gráfica, en el tono cuero de la marca; los valores también
// están siempre en una tabla o etiqueta (el tooltip solo complementa).
import { html, montar } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (nombre, attrs = {}) => {
  const el = document.createElementNS(NS, nombre);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

let globo;
function mostrarGlobo(x, y, valor, etiqueta) {
  if (!globo) {
    globo = document.createElement('div');
    globo.className = 'grafica-globo';
    globo.append(document.createElement('strong'), document.createElement('span'));
    document.body.appendChild(globo);
  }
  globo.firstChild.textContent = valor;
  globo.lastChild.textContent = etiqueta;
  globo.hidden = false;
  const r = globo.getBoundingClientRect();
  globo.style.left = `${Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2))}px`;
  globo.style.top = `${Math.max(8, y - r.height - 12)}px`;
}
function ocultarGlobo() { if (globo) globo.hidden = true; }

/** Elige un tope "redondo" para el eje (1, 2, 2.5, 5 × 10ⁿ). */
function topeRedondo(max) {
  if (max <= 0) return 1;
  const potencia = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (max <= m * potencia) return m * potencia;
  return 10 * potencia;
}

/**
 * Gráfica de columnas (una serie).
 * datos: [{ etiqueta, valor, titulo? }] · opciones: { formato(v), formatoEje(v), alto, resaltar (índice) }
 * Se vuelve a dibujar sola cuando cambia el ancho del contenedor.
 */
export function columnas(el, datos, { formato = String, formatoEje = formato, alto = 220, resaltar = -1 } = {}) {
  el.classList.add('grafica');
  const dibujar = () => {
    const ancho = Math.max(260, el.clientWidth || 600);
    const m = { arriba: 14, derecha: 8, abajo: 26, izquierda: 46 };
    const w = ancho - m.izquierda - m.derecha; const h = alto - m.arriba - m.abajo;
    const max = topeRedondo(Math.max(0, ...datos.map((d) => d.valor)));
    const min = Math.min(0, ...datos.map((d) => d.valor));
    const base = min < 0 ? -topeRedondo(-min) : 0;
    const y = (v) => m.arriba + h - ((v - base) / (max - base)) * h;
    const raiz = svg('svg', { width: ancho, height: alto, viewBox: `0 0 ${ancho} ${alto}`, role: 'img' });

    // Líneas guía y eje Y
    const pasos = 4;
    for (let i = 0; i <= pasos; i++) {
      const v = base + ((max - base) * i) / pasos;
      raiz.appendChild(svg('line', { x1: m.izquierda, x2: ancho - m.derecha, y1: y(v), y2: y(v), class: v === 0 ? 'eje' : 'guia' }));
      const t = svg('text', { x: m.izquierda - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'marca-eje' });
      t.textContent = formatoEje(v);
      raiz.appendChild(t);
    }

    const banda = w / Math.max(1, datos.length);
    const grosor = Math.max(3, Math.min(24, banda - 2));
    const cada = Math.ceil(datos.length / Math.max(1, Math.floor(w / 46)));
    datos.forEach((d, i) => {
      const cx = m.izquierda + banda * i + banda / 2;
      const y0 = y(0); const y1 = y(d.valor);
      const altoBarra = Math.abs(y1 - y0);
      if (altoBarra > 0.5) {
        const r = Math.min(4, grosor / 2, altoBarra);
        const x = cx - grosor / 2; const arriba = Math.min(y0, y1);
        // extremo de datos redondeado, base recta
        const ruta = d.valor >= 0
          ? `M${x},${y0} V${arriba + r} Q${x},${arriba} ${x + r},${arriba} H${x + grosor - r} Q${x + grosor},${arriba} ${x + grosor},${arriba + r} V${y0} Z`
          : `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + grosor - r} Q${x + grosor},${y1} ${x + grosor},${y1 - r} V${y0} Z`;
        raiz.appendChild(svg('path', { d: ruta, class: `barra${i === resaltar ? ' resaltada' : ''}${d.valor < 0 ? ' negativa' : ''}`, 'data-i': i }));
      }
      if (i % cada === 0) {
        const t = svg('text', { x: cx, y: alto - 8, 'text-anchor': 'middle', class: 'marca-eje' });
        t.textContent = d.etiqueta;
        raiz.appendChild(t);
      }
      // zona de contacto: toda la banda, no solo la barra
      const zona = svg('rect', { x: m.izquierda + banda * i, y: m.arriba, width: banda, height: h, class: 'zona', tabindex: 0, 'data-i': i });
      zona.setAttribute('aria-label', `${d.titulo || d.etiqueta}: ${formato(d.valor)}`);
      raiz.appendChild(zona);
    });

    const activar = (e) => {
      const zona = e.target.closest?.('.zona');
      raiz.querySelectorAll('.barra.activa').forEach((b) => b.classList.remove('activa'));
      if (!zona) { ocultarGlobo(); return; }
      const i = Number(zona.dataset.i); const d = datos[i];
      raiz.querySelector(`.barra[data-i="${i}"]`)?.classList.add('activa');
      const caja = zona.getBoundingClientRect();
      const escala = caja.height / h;
      mostrarGlobo(caja.left + caja.width / 2, caja.top + (Math.min(y(d.valor), y(0)) - m.arriba) * escala, formato(d.valor), d.titulo || d.etiqueta);
    };
    raiz.addEventListener('pointermove', activar);
    raiz.addEventListener('pointerleave', () => activar({ target: {} }));
    raiz.addEventListener('focusin', activar);
    raiz.addEventListener('focusout', () => activar({ target: {} }));
    el.replaceChildren(raiz);
  };
  dibujar();
  if (el._obs) el._obs.disconnect();
  let previo = el.clientWidth;
  el._obs = new ResizeObserver(() => { if (Math.abs(el.clientWidth - previo) > 4) { previo = el.clientWidth; dibujar(); } });
  el._obs.observe(el);
}

/**
 * Barras horizontales con nombre y valor (categorías, formas de pago, más vendidos).
 * filas: [{ nombre, valor, nota? }]
 */
export function barrasH(el, filas, { formato = String, vacio = 'Sin datos en este periodo' } = {}) {
  const max = Math.max(0, ...filas.map((f) => Math.abs(f.valor)));
  if (!filas.length || max === 0) { montar(el, html`<p class="texto-3 chico" style="padding:18px 0">${vacio}</p>`); return; }
  montar(el, html`<div class="barras-h">${filas.map((f) => html`
    <div class="barra-h" title="${f.nombre}: ${formato(f.valor)}">
      <div class="barra-h-cab"><span class="barra-h-nombre"><span class="corta">${f.nombre}</span>${f.nota ? html`<small>${f.nota}</small>` : ''}</span><strong class="num">${formato(f.valor)}</strong></div>
      <div class="barra-h-pista"><i style="width:${Math.max(1.5, (Math.abs(f.valor) / max) * 100)}%"></i></div>
    </div>`)}</div>`);
}
