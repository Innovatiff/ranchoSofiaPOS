// Genera los iconos PNG de las tres aplicaciones a partir del emblema.
// Uso: node herramientas/generar-iconos-app.mjs   (requiere playwright)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';

const emblema = readFileSync(new URL('../public/compartido/img/emblema.svg', import.meta.url), 'utf8');
const interior = emblema.replace(/<svg[^>]*>/, '').replace('</svg>', '').replace(/<circle cx="48" cy="48" r="48"[^>]*\/>/, '');
const variantes = {
  backoffice: ['#4a2d18', '#2a180c', '#140a04'],
  caja: ['#a8713f', '#74482a', '#452914'],
  app: ['#8a4a2a', '#5e2f1a', '#2f160b'],
};
const svg = ([a, b, c], escala) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
  <defs><linearGradient id="f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
  <rect width="96" height="96" fill="url(#f)"/>
  <g transform="translate(48 48) scale(${escala}) translate(-48 -48)">${interior}</g></svg>`;

const navegador = await chromium.launch();
const pagina = await navegador.newPage();
for (const [nombre, colores] of Object.entries(variantes)) {
  for (const [sufijo, tam, escala] of [['192', 192, 0.86], ['512', 512, 0.86], ['maskable-512', 512, 0.66], ['apple-180', 180, 0.8]]) {
    await pagina.setViewportSize({ width: tam, height: tam });
    await pagina.setContent(`<style>*{margin:0}svg{display:block;width:${tam}px;height:${tam}px}</style>${svg(colores, escala)}`);
    writeFileSync(new URL(`../public/compartido/img/${nombre}-${sufijo}.png`, import.meta.url), await pagina.screenshot({ type: 'png' }));
  }
}
await pagina.setViewportSize({ width: 64, height: 64 });
await pagina.setContent(`<style>*{margin:0}html,body{background:transparent}svg{display:block;width:64px;height:64px}</style>${emblema}`);
writeFileSync(new URL('../public/compartido/img/favicon.png', import.meta.url), await pagina.screenshot({ type: 'png', omitBackground: true }));
await navegador.close();
console.log('Iconos generados');
