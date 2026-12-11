// App del gerente — armazón: encabezado, barra inferior y navegación por pestañas.
import { iniciarApp } from '../compartido/sesion-ui.js';
import { html, ico, montar, iniciales } from '../compartido/ui.js';
import { estado } from '../compartido/datos.js';
import { indicadorConexion } from '../compartido/componentes.js';
import { escanear } from './acciones.js';
import { vistaInicio } from './vistas/inicio.js';
import { vistaProductos } from './vistas/productos.js';
import { vistaVentas } from './vistas/ventas.js';
import { vistaMas, vistaReportes, vistaCajas, vistaInventario } from './vistas/mas.js';

const RUTAS = {
  inicio: { titulo: 'Rancho Sofía', sub: 'Gerente', pestana: 'inicio', vista: vistaInicio },
  productos: { titulo: 'Productos', sub: 'Catálogo', pestana: 'productos', vista: vistaProductos },
  ventas: { titulo: 'Ventas', sub: 'Transacciones', pestana: 'ventas', vista: vistaVentas },
  mas: { titulo: 'Más', sub: 'Rancho Sofía', pestana: 'mas', vista: vistaMas },
  'mas/reportes': { titulo: 'Reportes', sub: 'Resumen del negocio', pestana: 'mas', atras: '#/mas', vista: vistaReportes },
  'mas/cajas': { titulo: 'Cajas', sub: 'Turnos y cortes', pestana: 'mas', atras: '#/mas', vista: vistaCajas },
  'mas/inventario': { titulo: 'Inventario', sub: 'Valor de existencias', pestana: 'mas', atras: '#/mas', vista: vistaInventario },
};

const PESTANAS = [
  { id: 'inicio', nombre: 'Inicio', icono: 'house' },
  { id: 'productos', nombre: 'Productos', icono: 'package' },
  null, // botón central de escanear
  { id: 'ventas', nombre: 'Ventas', icono: 'receipt-text' },
  { id: 'mas', nombre: 'Más', icono: 'menu' },
];

function leerRuta() {
  const [ruta, consulta = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const limpia = ruta.replace(/\/+$/, '');
  return { ruta: RUTAS[limpia] ? limpia : 'inicio', params: new URLSearchParams(consulta) };
}

function arrancar(raiz) {
  montar(raiz, html`
    <div class="app">
      <header class="app-cab">
        <div class="app-cab-izq" data-cab-izq></div>
        <div class="fila" style="gap:8px" data-cab-der>
          <a class="avatar" href="#/mas" aria-label="Mi cuenta">${iniciales(estado.perfil?.nombre)}</a>
        </div>
      </header>
      <main class="app-vista" id="vista"></main>
      <nav class="app-nav" aria-label="Secciones">
        ${PESTANAS.map((p) => p
          ? html`<a href="#/${p.id}" data-pestana="${p.id}">${ico(p.icono, 22)}<span>${p.nombre}</span></a>`
          : html`<button type="button" class="nav-escanear" data-escanear aria-label="Escanear código de barras">
              <span class="boton">${ico('scan-barcode', 28)}</span><span>Escanear</span></button>`)}
      </nav>
    </div>`);

  raiz.querySelector('[data-cab-der]').prepend(indicadorConexion());
  raiz.querySelector('[data-escanear]').addEventListener('click', () => escanear());

  let vista = raiz.querySelector('#vista');
  const cabIzq = raiz.querySelector('[data-cab-izq]');
  let limpiar = null;

  const navegar = () => {
    const { ruta, params } = leerRuta();
    const r = RUTAS[ruta];
    try { limpiar?.(); } catch (e) { console.error(e); }
    limpiar = null;
    montar(cabIzq, html`
      ${r.atras
        ? html`<a class="btn-icono" href="${r.atras}" aria-label="Volver" style="margin-left:-8px">${ico('arrow-left', 22)}</a>`
        : html`<img src="/compartido/img/emblema.svg" width="36" height="36" alt="">`}
      <div class="app-cab-titulo"><strong>${r.titulo}</strong><span>${r.sub}</span></div>`);
    raiz.querySelectorAll('[data-pestana]').forEach((a) => {
      const activa = a.dataset.pestana === r.pestana;
      a.classList.toggle('activo', activa);
      if (activa) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = `${r.titulo === 'Rancho Sofía' ? 'Gerente' : r.titulo} · Rancho Sofía`;
    // Cada vista recibe un contenedor nuevo: así sus oyentes de eventos desaparecen al salir.
    const nueva = document.createElement('main');
    nueva.className = 'app-vista'; nueva.id = 'vista';
    vista.replaceWith(nueva); vista = nueva;
    window.scrollTo(0, 0);
    limpiar = r.vista(vista, params) || null;
  };
  window.addEventListener('hashchange', navegar);
  navegar();
}

iniciarApp({ raiz: document.getElementById('raiz'), app: 'app', roles: ['gerente'], alEntrar: () => arrancar(document.getElementById('raiz')) });
