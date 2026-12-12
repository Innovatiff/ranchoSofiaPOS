// Service worker de Rancho Sofía POS.
// Estrategia: red primero para el código de la app (siempre la versión más reciente
// cuando hay internet) y caché como respaldo para abrir sin conexión.
// Los datos los sincroniza Firestore por su cuenta; aquí solo se guardan archivos.
const CACHE = 'rancho-sofia-v3';
const BASE = [
  '/', '/backoffice/', '/caja/', '/app/',
  '/compartido/base.css', '/compartido/ui.js', '/compartido/datos.js', '/compartido/calculos.js', '/compartido/firebase.js',
  '/compartido/firebase-config.js', '/compartido/iconos.js', '/compartido/componentes.js', '/compartido/sesion-ui.js',
  '/compartido/recibo.js', '/compartido/escaner.js', '/compartido/graficas.js',
  '/compartido/fuentes/inter.woff2', '/compartido/fuentes/roboto-slab.woff2', '/compartido/img/emblema.svg',
  '/vendor/firebase/firebase-app.js', '/vendor/firebase/firebase-auth.js', '/vendor/firebase/firebase-firestore.js',
  '/vendor/zxing.min.js',
  // Backoffice
  '/backoffice/backoffice.css', '/backoffice/main.js',
  '/backoffice/vistas/comun.js', '/backoffice/vistas/panel.js', '/backoffice/vistas/envivo.js', '/backoffice/vistas/ventas.js',
  '/backoffice/vistas/productos.js', '/backoffice/vistas/inventario.js', '/backoffice/vistas/cajas.js',
  '/backoffice/vistas/reportes.js', '/backoffice/vistas/ajustes.js',
  // Caja
  '/caja/caja.css', '/caja/main.js', '/caja/estado-caja.js', '/caja/cobro.js', '/caja/menu.js',
  // App del gerente
  '/app/app.css', '/app/main.js', '/app/acciones.js',
  '/app/vistas/inicio.js', '/app/vistas/productos.js', '/app/vistas/ventas.js', '/app/vistas/mas.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(BASE.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const INMUTABLE = /^\/(vendor|compartido\/fuentes|compartido\/img)\//;

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/__/')) return;

  if (INMUTABLE.test(url.pathname)) {
    // Bibliotecas, fuentes e imágenes: caché primero.
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
      if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
      return res;
    })));
    return;
  }
  // Código y páginas: red primero, caché si no hay conexión.
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('/') : Response.error()))));
});
