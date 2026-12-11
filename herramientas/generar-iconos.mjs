// Genera public/compartido/iconos.js a partir de lucide-static (licencia ISC).
// Uso: node herramientas/generar-iconos.mjs <ruta a node_modules/lucide-static/icons>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const origen = process.argv[2];
const nombres = `layout-dashboard activity receipt package boxes monitor chart-column settings users tag tags
search plus minus x check chevron-right chevron-left chevron-down chevron-up pencil trash-2 copy printer download upload
scan-barcode barcode camera image log-out lock menu ellipsis-vertical arrow-up-right arrow-down-right trending-up
trending-down triangle-alert circle-check info calendar clock refresh-cw wifi-off smartphone shopping-cart shopping-bag
percent dollar-sign hand-coins undo-2 eye funnel store user circle-user key-round sliders-horizontal history
arrow-left house delete pause play zap file-text database external-link star package-plus package-minus
clipboard-list door-open banknote credit-card wallet landmark circle-x circle-alert radio cloud-off cloud-check
arrow-down-to-line arrow-up-from-line receipt-text shield-check monitor-smartphone square-pen image-plus keyboard
list grid-2x2 flashlight rotate-ccw save circle-plus circle-minus hash ticket-percent laptop share ellipsis`.split(/\s+/);

const salida = {};
const faltan = [];
for (const n of nombres) {
  const ruta = join(origen, n + '.svg');
  if (!existsSync(ruta)) { faltan.push(n); continue; }
  const svg = readFileSync(ruta, 'utf8');
  const interior = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<svg[^>]*>/, '').replace('</svg>', '').replace(/\s*\n\s*/g, '').trim();
  salida[n] = interior;
}
if (faltan.length) console.error('No encontrados:', faltan.join(', '));
const codigo = `// Generado por herramientas/generar-iconos.mjs — iconos de Lucide (https://lucide.dev, licencia ISC).
// No editar a mano.
const TRAZOS = ${JSON.stringify(salida, null, 1)};

/** Devuelve el SVG (texto) de un icono. */
export function iconoSvg(nombre, tam = 20, clase = '') {
  const t = TRAZOS[nombre] || TRAZOS['circle-alert'];
  return \`<svg class="ico \${clase}" width="\${tam}" height="\${tam}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">\${t}</svg>\`;
}
export const ICONOS = Object.keys(TRAZOS);
`;
writeFileSync(new URL('../public/compartido/iconos.js', import.meta.url), codigo);
console.log('Iconos:', Object.keys(salida).length);
