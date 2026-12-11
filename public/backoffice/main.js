// Backoffice de Rancho Sofía: armazón (menú lateral, barra superior) y rutas.
import { iniciarApp } from '../compartido/sesion-ui.js';
import { html, ico, montar, marca, iniciales, confirmar, instalarApp, estaInstalada } from '../compartido/ui.js';
import { estado, salir, alCambiar, zona } from '../compartido/datos.js';
import { estadoStock, fechaHora } from '../compartido/calculos.js';
import { indicadorConexion } from '../compartido/componentes.js';

const RUTAS = [
  { id: 'panel', nombre: 'Panel', icono: 'layout-dashboard', sub: 'Resumen de hoy', carga: () => import('./vistas/panel.js') },
  { id: 'en-vivo', nombre: 'En vivo', icono: 'activity', sub: 'Lo que está pasando en la tienda ahora', carga: () => import('./vistas/envivo.js') },
  { id: 'ventas', nombre: 'Transacciones', icono: 'receipt-text', sub: 'Ventas y devoluciones', carga: () => import('./vistas/ventas.js') },
  { separador: 'Catálogo' },
  { id: 'productos', nombre: 'Productos', icono: 'tags', sub: 'Precios, costos y catálogo', carga: () => import('./vistas/productos.js') },
  { id: 'inventario', nombre: 'Inventario', icono: 'boxes', sub: 'Existencias y movimientos', carga: () => import('./vistas/inventario.js') },
  { separador: 'Operación' },
  { id: 'cajas', nombre: 'Cajas', icono: 'monitor', sub: 'Cajas registradoras y cortes', carga: () => import('./vistas/cajas.js') },
  { id: 'reportes', nombre: 'Reportes', icono: 'chart-column', sub: 'Resultados del negocio', carga: () => import('./vistas/reportes.js') },
  { id: 'ajustes', nombre: 'Ajustes', icono: 'settings', sub: 'Tienda, impuestos, empleados y accesos', carga: () => import('./vistas/ajustes.js') },
];

const raiz = document.getElementById('raiz');
let limpiar = null;

iniciarApp({ raiz, app: 'backoffice', roles: ['gerente'], alEntrar: arrancar });

function arrancar({ perfil }) {
  montar(raiz, html`
    <div class="bo">
      <aside class="bo-lado" data-lado>
        <div class="bo-lado-cab">${marca({ sub: 'Backoffice', clara: true, tam: 40 })}</div>
        <nav class="bo-nav" aria-label="Secciones">
          ${RUTAS.map((r) => r.separador
            ? html`<div class="bo-nav-sep">${r.separador}</div>`
            : html`<a href="#/${r.id}" data-ruta="${r.id}">${ico(r.icono, 19)}<span>${r.nombre}</span>
                ${r.id === 'inventario' ? html`<b class="bo-nav-cuenta" data-alerta-stock hidden></b>` : ''}
                ${r.id === 'en-vivo' ? html`<i class="pulso"></i>` : ''}</a>`)}
        </nav>
        <div class="bo-lado-pie">
          <div class="bo-atajos">
            <a href="/caja/" target="_blank" rel="noopener">${ico('monitor', 16)} Abrir Caja</a>
            <a href="/app/" target="_blank" rel="noopener">${ico('smartphone', 16)} App del gerente</a>
            ${estaInstalada() ? '' : html`<button type="button" data-instalar>${ico('download', 16)} Instalar Backoffice</button>`}
          </div>
          <div class="bo-usuario">
            <div class="avatar">${iniciales(perfil.nombre)}</div>
            <div class="crece"><strong class="corta">${perfil.nombre}</strong><span>Gerente</span></div>
            <button type="button" class="btn-icono" data-salir aria-label="Cerrar sesión" title="Cerrar sesión">${ico('log-out', 18)}</button>
          </div>
        </div>
      </aside>
      <div class="bo-velo" data-velo></div>
      <div class="bo-principal">
        <header class="bo-barra">
          <button type="button" class="btn-icono bo-menu" data-menu aria-label="Menú">${ico('menu', 22)}</button>
          <div class="crece"><h1 data-titulo></h1><p class="texto-3 chico corta" data-sub></p></div>
          <div class="fila" data-barra-der><span class="bo-fecha chico texto-3" data-fecha></span></div>
        </header>
        <main class="bo-contenido" data-contenido></main>
      </div>
    </div>`);

  raiz.querySelector('[data-barra-der]').prepend(indicadorConexion());
  const lado = raiz.querySelector('[data-lado]');
  const cerrarMenu = () => lado.classList.remove('abierto');
  raiz.querySelector('[data-menu]').addEventListener('click', () => lado.classList.toggle('abierto'));
  raiz.querySelector('[data-velo]').addEventListener('click', cerrarMenu);
  lado.addEventListener('click', (e) => { if (e.target.closest('a[data-ruta]')) cerrarMenu(); });
  raiz.querySelector('[data-instalar]')?.addEventListener('click', () => instalarApp('el Backoffice'));
  raiz.querySelector('[data-salir]').addEventListener('click', async () => {
    if (await confirmar({ titulo: '¿Cerrar sesión?', mensaje: 'Tendrá que volver a escribir su correo y contraseña para entrar.', textoSi: 'Cerrar sesión' })) salir();
  });

  const pintarFecha = () => { raiz.querySelector('[data-fecha]').textContent = fechaHora(new Date(), zona()); };
  pintarFecha(); setInterval(pintarFecha, 30000);

  const pintarAlerta = () => {
    const n = estado.productos.filter((p) => p.activo && ['bajo', 'agotado'].includes(estadoStock(p))).length;
    const el = raiz.querySelector('[data-alerta-stock]');
    el.hidden = n === 0; el.textContent = n;
  };
  alCambiar('productos', pintarAlerta); pintarAlerta();
  alCambiar('config', () => { document.title = `Backoffice · ${estado.config.nombre}`; });

  window.addEventListener('hashchange', navegar);
  navegar();
}

async function navegar() {
  const id = location.hash.replace(/^#\//, '').split('?')[0] || 'panel';
  const ruta = RUTAS.find((r) => r.id === id) || RUTAS[0];
  if (ruta.id !== id) { location.hash = `#/${ruta.id}`; return; }
  raiz.querySelectorAll('[data-ruta]').forEach((a) => a.classList.toggle('activo', a.dataset.ruta === ruta.id));
  raiz.querySelector('[data-titulo]').textContent = ruta.nombre;
  raiz.querySelector('[data-sub]').textContent = ruta.sub;
  const contenido = raiz.querySelector('[data-contenido]');
  try { limpiar?.(); } catch (e) { console.error(e); }
  limpiar = null;
  contenido.scrollTop = 0; window.scrollTo(0, 0);
  montar(contenido, html`<div class="cargando-bloque"><span class="giro"></span></div>`);
  try {
    const modulo = await ruta.carga();
    if ((location.hash.replace(/^#\//, '').split('?')[0] || 'panel') !== ruta.id) return;
    // Cada vista recibe un contenedor nuevo: así sus eventos no se acumulan al navegar.
    const lienzo = document.createElement('div');
    contenido.replaceChildren(lienzo);
    limpiar = modulo.vista(lienzo) || null;
  } catch (e) {
    console.error(e);
    montar(contenido, html`<div class="vacio"><h3>No se pudo abrir esta sección</h3><p>Revise su conexión e intente de nuevo.</p></div>`);
  }
}
