// Caja registradora de Rancho Sofía: pantalla del empleado para registrar ventas y cobrar.
import { iniciarApp } from '../compartido/sesion-ui.js';
import {
  html, ico, montar, crear, aviso, avisarError, confirmar, abrirModal, hayModal, pitido, iniciales, vacio, marca, debounce, leerFormulario,
} from '../compartido/ui.js';
import {
  estado, alCambiar, fijarActor, zona, tasaBp, abrirTurno, observarTurno, observarVentasTurno, buscarPorCodigo, productoPorId,
  nombreCategoria, categoriaPorId, salir,
} from '../compartido/datos.js';
import { dinero, precioFinal, coincide, estadoStock, fechaHora, aCentavos, aCampo } from '../compartido/calculos.js';
import { pedirPin, abrirEscaner, hidratarFotos, indicadorConexion } from '../compartido/componentes.js';
import { escucharLector } from '../compartido/escaner.js';
import {
  S, nuevoTicket, uid, esGerenteActor, descuentoLinea, totales, enEspera, guardarEspera, respaldarTicket, recuperarTicket, tecladoMonto, teclaFisica,
} from './estado-caja.js';
import { abrirCobro } from './cobro.js';
import { abrirMenu } from './menu.js';

const raiz = document.getElementById('raiz');
const CLAVE_CAJA = 'rs_caja_id';
let pantalla = '';
let turnoConectado = null;
let bajasTurno = [];
let app = null;      // elemento raíz de la pantalla de venta
let reloj = null;

const hora = () => fechaHora(new Date(), zona(), { soloHora: true });
const cajasActivas = () => estado.cajas.filter((c) => c.activa !== false);

// ── Arranque y rutas ────────────────────────────────────────────────────────

iniciarApp({
  raiz, app: 'caja', roles: ['caja', 'gerente'],
  alEntrar: () => {
    elegirCajaGuardada();
    alCambiar('cajas', alCambiarCajas);
    alCambiar('productos', () => { if (pantalla === 'venta') { pintarRejilla(); pintarTicket(); } });
    alCambiar('categorias', () => { if (pantalla === 'venta') { pintarChips(); pintarRejilla(); } });
    alCambiar('config', () => { if (pantalla === 'venta') pintarTicket(); });
    alCambiar('empleados', () => { if (pantalla === 'bloqueo') pintarBloqueo(); });
    escucharLector((codigo) => { if (pantalla === 'venta' && !hayModal()) agregarPorCodigo(codigo); });
    document.addEventListener('keydown', atajos);
    reloj = setInterval(() => document.querySelectorAll('[data-reloj]').forEach((el) => { el.textContent = hora(); }), 20000);
    ruta();
  },
});

function elegirCajaGuardada() {
  const id = localStorage.getItem(CLAVE_CAJA);
  const activas = cajasActivas();
  S.caja = activas.find((c) => c.id === id) || (activas.length === 1 ? activas[0] : null);
  if (S.caja) { localStorage.setItem(CLAVE_CAJA, S.caja.id); S.ticket = recuperarTicket(); }
}

function alCambiarCajas() {
  if (!S.caja) { if (pantalla === 'elegir') pintarElegirCaja(); return; }
  const previa = S.caja.turno_id || null;
  const actual = cajasActivas().find((c) => c.id === S.caja.id);
  if (!actual) { S.caja = null; localStorage.removeItem(CLAVE_CAJA); ruta(); return; }
  S.caja = actual;
  if ((actual.turno_id || null) !== previa) ruta();
  else if (pantalla === 'bloqueo') pintarBloqueo();
}

function ruta() {
  if (!S.caja) { desconectarTurno(); pintarElegirCaja(); return; }
  if (!S.empleado) { pintarBloqueo(); return; }
  if (!S.caja.turno_id) { desconectarTurno(); pintarAbrir(); return; }
  conectarTurno(S.caja.turno_id);
  if (pantalla !== 'venta') pintarVenta();
}

function conectarTurno(id) {
  if (turnoConectado === id) return;
  desconectarTurno();
  turnoConectado = id;
  bajasTurno = [
    observarTurno(id, (t) => { S.turno = t; }),
    observarVentasTurno(id, (v) => { S.ventasTurno = v; }),
  ];
}
function desconectarTurno() {
  bajasTurno.forEach((b) => b());
  bajasTurno = []; turnoConectado = null; S.turno = null; S.ventasTurno = [];
}

function bloquear() {
  S.empleado = null; fijarActor(null);
  ruta();
}

async function cambiarCaja() {
  if (S.ticket.lineas.length) { aviso('Termine o cancele el ticket actual antes de cambiar de caja.', 'alerta'); return; }
  if (cajasActivas().length < 2) { aviso('Solo hay una caja registrada. El gerente puede crear más en el Backoffice.', 'info', 5000); return; }
  if (S.empleado && !esGerenteActor()) {
    const g = await pedirPin({ titulo: 'Autorización de gerente', subtitulo: 'Para asignar otra caja a este dispositivo.', soloGerente: true });
    if (!g) return;
  }
  S.caja = null; localStorage.removeItem(CLAVE_CAJA);
  ruta();
}

S.acciones = {
  bloquear, cambiarCaja,
  ticketCobrado: () => { S.ticket = nuevoTicket(); respaldarTicket(); cerrarHoja(); pintarTicket(); },
  turnoCerrado: () => { S.empleado = null; fijarActor(null); ruta(); },
  enfocarBusqueda: () => enfocarBusqueda(),
};

// ── Pantallas oscuras: elegir caja, bloqueo y apertura ──────────────────────

const pieOscuro = (acciones) => html`
  <footer class="puerta-pie">
    ${acciones}
    <span class="puerta-reloj num" data-reloj>${hora()}</span>
  </footer>`;

function pintarElegirCaja() {
  pantalla = 'elegir';
  const activas = cajasActivas();
  montar(raiz, html`
    <div class="puerta">
      <header class="puerta-cab">${marca({ sub: 'Caja', clara: true, tam: 44 })}</header>
      <main class="puerta-centro">
        <h1>¿Qué caja es este equipo?</h1>
        <p class="puerta-sub">Se elige una sola vez. Después puede cambiarse desde el menú con el PIN de un gerente.</p>
        ${activas.length ? html`
          <div class="puerta-rejilla">
            ${activas.map((c) => html`
              <button type="button" class="persona" data-caja="${c.id}">
                <span class="persona-avatar persona-caja">${ico('monitor', 26)}</span>
                <strong>${c.nombre}</strong>
                <small>${c.turno_id ? 'Turno abierto' : 'Cerrada'}</small>
              </button>`)}
          </div>`
          : html`<div class="puerta-aviso">${ico('circle-alert', 20)} No hay cajas activas. Pida al gerente que cree una en el Backoffice.</div>`}
      </main>
      ${pieOscuro(html`<button type="button" class="puerta-enlace" data-salir>${ico('log-out', 16)} Cerrar sesión</button>`)}
    </div>`);
  raiz.firstElementChild.addEventListener('click', (e) => {
    const b = e.target.closest('[data-caja]');
    if (b) {
      S.caja = cajasActivas().find((c) => c.id === b.dataset.caja) || null;
      if (S.caja) { localStorage.setItem(CLAVE_CAJA, S.caja.id); S.ticket = recuperarTicket(); }
      ruta();
    } else if (e.target.closest('[data-salir]')) salir().catch(avisarError);
  });
}

function pintarBloqueo() {
  pantalla = 'bloqueo';
  const empleados = estado.empleados.filter((e) => e.activo);
  montar(raiz, html`
    <div class="puerta">
      <header class="puerta-cab">
        ${marca({ sub: S.caja.nombre, clara: true, tam: 44 })}
        <span class="puerta-estado ${S.caja.turno_id ? 'abierta' : ''}"><i></i>${S.caja.turno_id ? 'Caja abierta' : 'Caja cerrada'}</span>
      </header>
      <main class="puerta-centro">
        <h1>¿Quién atiende?</h1>
        <p class="puerta-sub">Toque su nombre e ingrese su PIN.</p>
        ${empleados.length ? html`
          <div class="puerta-rejilla">
            ${empleados.map((e) => html`
              <button type="button" class="persona" data-empleado="${e.id}">
                <span class="persona-avatar">${iniciales(e.nombre)}</span>
                <strong>${e.nombre}</strong>
                <small>${e.rol === 'gerente' ? 'Gerente' : 'Cajero'}</small>
              </button>`)}
          </div>`
          : html`<div class="puerta-aviso">${ico('circle-alert', 20)} No hay empleados activos. El gerente puede agregarlos en el Backoffice.</div>`}
      </main>
      ${pieOscuro(html`
        ${cajasActivas().length > 1 ? html`<button type="button" class="puerta-enlace" data-cambiar-caja>${ico('monitor', 16)} Cambiar de caja</button>` : ''}
        <button type="button" class="puerta-enlace" data-salir>${ico('log-out', 16)} Cerrar sesión</button>`)}
    </div>`);
  raiz.firstElementChild.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-empleado]');
    if (b) {
      const empleado = estado.empleados.find((x) => x.id === b.dataset.empleado);
      if (!empleado) return;
      const ok = await pedirPin({ titulo: empleado.nombre, subtitulo: 'Ingrese su PIN', empleado });
      if (!ok) return;
      S.empleado = ok; fijarActor(ok);
      ruta();
    } else if (e.target.closest('[data-cambiar-caja]')) {
      const g = await pedirPin({ titulo: 'Autorización de gerente', subtitulo: 'Para asignar otra caja a este dispositivo.', soloGerente: true });
      if (g) { S.caja = null; localStorage.removeItem(CLAVE_CAJA); ruta(); }
    } else if (e.target.closest('[data-salir]')) {
      const g = await pedirPin({ titulo: 'Autorización de gerente', subtitulo: 'Para cerrar la sesión de este dispositivo.', soloGerente: true });
      if (g) salir().catch(avisarError);
    }
  });
}

function pintarAbrir() {
  pantalla = 'abrir';
  let fondo = null;
  montar(raiz, html`
    <div class="puerta">
      <header class="puerta-cab">
        ${marca({ sub: S.caja.nombre, clara: true, tam: 44 })}
        <span class="puerta-estado"><i></i>Caja cerrada</span>
      </header>
      <main class="puerta-centro">
        <div class="apertura tarjeta">
          <div class="apertura-cab">
            <span class="apertura-ico">${ico('door-open', 24)}</span>
            <div><h2>Abrir ${S.caja.nombre}</h2><p class="texto-3 chico">Atiende ${S.empleado.nombre}</p></div>
          </div>
          <div class="apertura-monto"><span>Fondo inicial en efectivo</span><strong class="num" data-fondo>$0.00</strong></div>
          <div class="chips apertura-chips">
            ${[0, 5000, 10000, 15000, 20000].map((v) => html`<button type="button" class="chip" data-fondo-rapido="${v}">${v ? dinero(v).replace('.00', '') : 'Sin fondo'}</button>`)}
          </div>
          <div data-teclado></div>
          <button type="button" class="btn btn-pri btn-xg btn-bloque" data-abrir>${ico('door-open', 22)} Abrir caja</button>
        </div>
      </main>
      ${pieOscuro(html`<button type="button" class="puerta-enlace" data-otro>${ico('users', 16)} Cambiar de cajero</button>`)}
    </div>`);
  const pie = raiz.firstElementChild;
  const vista = pie.querySelector('[data-fondo]');
  const teclado = tecladoMonto(pie.querySelector('[data-teclado]'), {
    alCambiar: (c) => { fondo = c; vista.textContent = dinero(c || 0); },
  });
  const abrir = () => {
    try {
      abrirTurno({ caja: S.caja, fondo: fondo || 0, empleado: S.empleado })
        .then(() => { pitido(990, 100); aviso(`${S.caja.nombre} abierta. ¡Buenas ventas!`); })
        .catch(avisarError);
    } catch (e) { avisarError(e); }
  };
  pie.addEventListener('click', (e) => {
    const rapido = e.target.closest('[data-fondo-rapido]');
    if (rapido) teclado.fijar(Number(rapido.dataset.fondoRapido));
    else if (e.target.closest('[data-abrir]')) abrir();
    else if (e.target.closest('[data-otro]')) bloquear();
  });
  pie.tabIndex = -1;
  pie.addEventListener('keydown', (e) => {
    if (hayModal()) return;
    if (e.key === 'Enter') { e.preventDefault(); abrir(); return; }
    const k = teclaFisica(e);
    if (k) { e.preventDefault(); teclado.tecla(k); }
  });
  pie.focus({ preventScroll: true });
}

// ── Pantalla de venta ───────────────────────────────────────────────────────

function pintarVenta() {
  pantalla = 'venta';
  montar(raiz, html`
    <div class="caja-app">
      <header class="barra">
        ${marca({ sub: S.caja.nombre, clara: true, tam: 38 })}
        <div class="barra-der">
          <span data-conexion></span>
          <span class="barra-reloj num" data-reloj>${hora()}</span>
          <button type="button" class="barra-cajero" data-accion="cajero" title="Cambiar de cajero">
            <span class="avatar">${iniciales(S.empleado.nombre)}</span>
            <span class="barra-cajero-txt"><strong class="corta">${S.empleado.nombre}</strong><small>${esGerenteActor() ? 'Gerente' : 'Cajero'}</small></span>
          </button>
          <button type="button" class="barra-menu" data-accion="menu" aria-label="Menú de la caja">${ico('menu', 22)}<span>Menú</span></button>
        </div>
      </header>
      <div class="cuerpo">
        <section class="catalogo">
          <div class="cat-herramientas">
            <div class="buscador">${ico('search', 18)}
              <input class="entrada entrada-g" type="search" id="buscar" placeholder="${matchMedia('(max-width: 720px)').matches ? 'Buscar producto…' : 'Buscar producto, clave o código…'}" autocomplete="off" enterkeyhint="search" value="${S.busqueda}">
            </div>
            <button type="button" class="btn btn-sec btn-g cat-btn" data-accion="escanear" title="Escanear con la cámara">${ico('scan-barcode', 20)}<span>Escanear</span></button>
            <button type="button" class="btn btn-sec btn-g cat-btn" data-accion="libre" title="Vender un artículo que no está en el catálogo">${ico('circle-plus', 20)}<span>Artículo libre</span></button>
          </div>
          <div class="chips cat-chips" data-chips></div>
          <div class="rejilla-prod" data-rejilla></div>
        </section>
        <aside class="ticket" data-ticket aria-label="Ticket"></aside>
      </div>
      <button type="button" class="barra-ticket" data-accion="ver-ticket"></button>
    </div>`);
  app = raiz.firstElementChild;
  app.querySelector('[data-conexion]').replaceWith(indicadorConexion());

  const buscar = app.querySelector('#buscar');
  buscar.addEventListener('input', debounce(() => { S.busqueda = buscar.value; pintarRejilla(); }, 120));
  buscar.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const texto = buscar.value.trim();
    if (!texto) return;
    const porCodigo = buscarPorCodigo(texto);
    const visibles = productosVisibles();
    const p = (porCodigo && porCodigo.activo !== false ? porCodigo : null) || (visibles.length === 1 ? visibles[0] : null);
    if (p) { agregarProducto(p, { sonido: true }); buscar.value = ''; S.busqueda = ''; pintarRejilla(); }
    else if (!visibles.length) aviso('No se encontró ningún producto.', 'alerta');
  });

  app.addEventListener('click', alClic);
  pintarChips(); pintarRejilla(); pintarTicket();
  if (!matchMedia('(pointer: coarse)').matches) buscar.focus();
}

function enfocarBusqueda() {
  if (pantalla !== 'venta' || matchMedia('(pointer: coarse)').matches) return;
  app?.querySelector('#buscar')?.focus();
}

function productosVisibles() {
  return estado.productos.filter((p) => p.activo !== false
    && (!S.categoria || p.categoria_id === S.categoria)
    && coincide(p, S.busqueda, nombreCategoria(p.categoria_id)));
}

function pintarChips() {
  if (!app) return;
  const activos = estado.productos.filter((p) => p.activo !== false);
  const conProductos = estado.categorias.filter((c) => activos.some((p) => p.categoria_id === c.id));
  if (S.categoria && !conProductos.some((c) => c.id === S.categoria)) S.categoria = '';
  montar(app.querySelector('[data-chips]'), html`
    <button type="button" class="chip ${S.categoria ? '' : 'activo'}" data-categoria="">Todos <span class="cuenta">${activos.length}</span></button>
    ${conProductos.map((c) => html`
      <button type="button" class="chip ${S.categoria === c.id ? 'activo' : ''}" data-categoria="${c.id}">
        <i class="punto" style="background:${c.color || '#8b5a33'}"></i>${c.nombre}</button>`)}`);
}

const enTicket = (id) => S.ticket.lineas.reduce((s, l) => s + (l.producto_id === id ? l.cantidad : 0), 0);

function pintarRejilla() {
  if (!app) return;
  const lista = productosVisibles();
  const cont = app.querySelector('[data-rejilla]');
  if (!lista.length) {
    montar(cont, html`<div class="rejilla-vacia">${vacio({
      icono: 'search', titulo: estado.productos.length ? 'Sin resultados' : 'Aún no hay productos',
      texto: estado.productos.length ? 'Pruebe con otra palabra o venda un "Artículo libre".' : 'El gerente puede registrar productos desde el Backoffice o la App.',
    })}</div>`);
    return;
  }
  const tasa = tasaBp();
  montar(cont, lista.slice(0, 400).map((p) => {
    const st = estadoStock(p);
    const color = categoriaPorId(p.categoria_id)?.color || '#8b5a33';
    const final = precioFinal(p, tasa);
    const n = enTicket(p.id);
    return html`
      <button type="button" class="prod ${st === 'agotado' ? 'prod-agotado' : ''}" data-prod="${p.id}" style="--cat:${color}">
        <span class="prod-foto" ${p.foto_v ? html`data-foto="${p.id}" data-v="${p.foto_v}"` : ''}>${iniciales(p.nombre)}</span>
        ${st === 'agotado' ? html`<span class="prod-stock agotado">Agotado</span>` : st === 'bajo' ? html`<span class="prod-stock bajo">Quedan ${p.stock}</span>` : ''}
        <span class="prod-cant" data-burbuja ${n ? '' : 'hidden'}>${n}</span>
        <span class="prod-cuerpo">
          <span class="prod-nombre">${p.nombre}</span>
          <span class="prod-detalle">${p.detalle || nombreCategoria(p.categoria_id)}</span>
          <span class="prod-precio num">${dinero(p.precio)}${final !== p.precio ? html`<small>${dinero(final)} con ${estado.config.impuesto_nombre}</small>` : ''}</span>
        </span>
      </button>`;
  }));
  hidratarFotos(cont);
}

function pintarBurbujas() {
  app?.querySelectorAll('[data-prod]').forEach((el) => {
    const n = enTicket(el.dataset.prod);
    const b = el.querySelector('[data-burbuja]');
    b.hidden = !n; b.textContent = n;
  });
}

// ── Ticket ──────────────────────────────────────────────────────────────────

function pintarTicket() {
  if (!app || pantalla !== 'venta') return;
  const t = totales();
  const lineas = S.ticket.lineas;
  const espera = enEspera().length;
  const imp = estado.config.impuesto_nombre || 'Impuesto';
  const g = S.ticket.descuentoGlobal;
  montar(app.querySelector('[data-ticket]'), html`
    <header class="ticket-cab">
      <button type="button" class="btn-icono ticket-cerrar" data-accion="cerrar-ticket" aria-label="Volver al catálogo">${ico('chevron-down', 22)}</button>
      <h2>Ticket ${t.articulos ? html`<span class="ticket-cuenta num">${t.articulos}</span>` : ''}</h2>
      <div class="fila" style="gap:4px">
        <button type="button" class="btn btn-fantasma btn-ch" data-accion="espera" title="Tickets en espera">${ico('pause', 16)} En espera${espera ? html` <span class="ticket-cuenta num">${espera}</span>` : ''}</button>
        <button type="button" class="btn-icono" data-accion="cancelar" title="Cancelar venta" aria-label="Cancelar venta" ${lineas.length ? '' : 'disabled'}>${ico('trash-2', 19)}</button>
      </div>
    </header>
    <div class="ticket-lineas">
      ${lineas.length ? lineas.map((l) => {
        const desc = descuentoLinea(l);
        const p = l.producto_id ? productoPorId(l.producto_id) : null;
        const sinStock = p?.controla_stock && (p.stock || 0) < enTicket(p.id);
        return html`
          <div class="linea" data-linea="${l.uid}">
            <button type="button" class="linea-info" data-accion="editar-linea" data-uid="${l.uid}">
              <span class="linea-nombre">${l.nombre}</span>
              <span class="linea-sub">${[l.detalle, `${dinero(l.precio)} c/u`].filter(Boolean).join(' · ')}
                ${desc ? html`<em>−${dinero(desc)}${l.descTipo === 'porcentaje' ? ` (${l.descValor}%)` : ''}</em>` : ''}
                ${sinStock ? html`<em class="linea-alerta">sin existencia</em>` : ''}</span>
            </button>
            <div class="paso-cant">
              <button type="button" data-accion="menos" data-uid="${l.uid}" aria-label="${l.cantidad > 1 ? 'Menos' : 'Quitar'}">${ico(l.cantidad > 1 ? 'minus' : 'trash-2', 16)}</button>
              <output class="num">${l.cantidad}</output>
              <button type="button" data-accion="mas" data-uid="${l.uid}" aria-label="Más">${ico('plus', 16)}</button>
            </div>
            <strong class="linea-total num">${dinero(l.precio * l.cantidad - desc)}</strong>
          </div>`;
      }) : html`
        <div class="ticket-vacio">
          <span class="vacio-ico">${ico('shopping-bag', 28)}</span>
          <h3>Ticket vacío</h3>
          <p>Toque un producto, búsquelo o escanee su código para empezar la venta.</p>
        </div>`}
    </div>
    <footer class="ticket-pie">
      <div class="ticket-acciones">
        <button type="button" class="btn btn-sec btn-ch" data-accion="descuento" ${lineas.length ? '' : 'disabled'}>${ico('ticket-percent', 16)} ${g ? 'Cambiar descuento' : 'Descuento'}</button>
        <button type="button" class="btn btn-sec btn-ch" data-accion="pausar" ${lineas.length ? '' : 'disabled'}>${ico('pause', 16)} Poner en espera</button>
      </div>
      <div class="totales ticket-totales">
        ${t.descuento ? html`<div class="positivo"><span>${g ? (g.tipo === 'porcentaje' ? `Descuento (${g.valor}% al ticket)` : 'Descuento al ticket') : 'Descuento aplicado'}</span><span class="num">−${dinero(t.descuento)}</span></div>` : ''}
        <div><span>Subtotal</span><span class="num">${dinero(t.subtotal)}</span></div>
        <div><span>${imp}</span><span class="num">${dinero(t.impuesto)}</span></div>
      </div>
      <button type="button" class="btn btn-pri btn-xg btn-bloque cobrar" data-accion="cobrar" ${lineas.length ? '' : 'disabled'}>
        <span>Cobrar</span><strong class="num">${dinero(t.total)}</strong>
      </button>
    </footer>`);
  const barra = app.querySelector('.barra-ticket');
  barra.innerHTML = html`
    <span class="barra-ticket-cuenta num">${t.articulos}</span>
    <span class="crece">${t.articulos ? 'Ver ticket' : 'Ticket vacío'}</span>
    <strong class="num">${dinero(t.total)}</strong>${ico('chevron-up', 20)}`.toString();
  barra.classList.toggle('con-articulos', t.articulos > 0);
  pintarBurbujas();
}

function cambioTicket() { respaldarTicket(); pintarTicket(); }
const abrirHoja = () => app?.classList.add('ticket-abierto');
const cerrarHoja = () => app?.classList.remove('ticket-abierto');

function agregarProducto(p, { sonido = false } = {}) {
  let linea = S.ticket.lineas.find((l) => l.producto_id === p.id && !l.descTipo);
  if (linea) linea.cantidad += 1;
  else {
    linea = {
      uid: uid(), producto_id: p.id, nombre: p.nombre, detalle: p.detalle || '', precio: p.precio, cantidad: 1,
      gravable: p.gravable !== false, incluye_impuesto: !!p.incluye_impuesto, descTipo: null, descValor: 0,
    };
    S.ticket.lineas.push(linea);
  }
  if (sonido) pitido(1040, 70);
  if (p.controla_stock && (p.stock || 0) < enTicket(p.id)) {
    aviso(`Ojo: "${p.nombre}" ${p.stock > 0 ? `solo tiene ${p.stock} en existencia` : 'aparece sin existencia'}. Puede venderlo de todos modos.`, 'alerta', 3600);
  }
  cambioTicket();
  const el = app?.querySelector(`[data-linea="${linea.uid}"]`);
  el?.classList.add('linea-nueva');
  el?.scrollIntoView({ block: 'nearest' });
}

function agregarPorCodigo(codigo) {
  const p = buscarPorCodigo(codigo);
  if (p && p.activo !== false) agregarProducto(p, { sonido: true });
  else { pitido(220, 220); aviso(p ? `"${p.nombre}" no está disponible para la venta.` : `Código ${codigo} no encontrado.`, 'alerta'); }
}

/** Pide PIN de gerente si el descuento supera el máximo permitido al cajero. */
async function autorizarDescuento(porcentaje) {
  const maximo = Number(estado.config.descuento_max_cajero) || 0;
  if (esGerenteActor() || porcentaje <= maximo + 0.001) return true;
  const g = await pedirPin({
    titulo: 'Autorización de gerente', soloGerente: true,
    subtitulo: `El descuento (${porcentaje.toFixed(porcentaje % 1 ? 1 : 0)}%) supera el máximo de ${maximo}% para cajeros.`,
  });
  return !!g;
}

/** Controles de descuento compartidos por la edición de línea y el descuento al ticket. */
const camposDescuento = (tipo, valor) => html`
  <div class="segmento segmento-bloque" data-desc-tipo>
    <button type="button" data-v="" class="${!tipo ? 'activo' : ''}">Sin descuento</button>
    <button type="button" data-v="porcentaje" class="${tipo === 'porcentaje' ? 'activo' : ''}">${ico('percent', 15)} Porcentaje</button>
    <button type="button" data-v="monto" class="${tipo === 'monto' ? 'activo' : ''}">${ico('dollar-sign', 15)} Monto</button>
  </div>
  <div class="campo" data-desc-campo ${tipo ? '' : 'hidden'}>
    <label for="desc-valor" data-desc-etq>${tipo === 'monto' ? 'Monto a descontar' : 'Porcentaje a descontar'}</label>
    <input class="entrada entrada-g entrada-dinero" id="desc-valor" inputmode="decimal" autocomplete="off"
      value="${tipo === 'monto' ? aCampo(valor) : tipo === 'porcentaje' ? valor : ''}" placeholder="0">
    <div class="chips mt-1" data-desc-rapidos ${tipo === 'monto' ? 'hidden' : ''}>
      ${[5, 10, 15, 20].map((n) => html`<button type="button" class="chip" data-pct="${n}">${n}%</button>`)}
    </div>
  </div>`;

function controlarDescuento(m, tipoInicial, alCambiarValor) {
  let tipo = tipoInicial || '';
  const campo = m.el.querySelector('[data-desc-campo]');
  const entrada = m.el.querySelector('#desc-valor');
  m.el.querySelector('[data-desc-tipo]').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    tipo = b.dataset.v;
    m.el.querySelectorAll('[data-desc-tipo] button').forEach((x) => x.classList.toggle('activo', x === b));
    campo.hidden = !tipo;
    m.el.querySelector('[data-desc-etq]').textContent = tipo === 'monto' ? 'Monto a descontar' : 'Porcentaje a descontar';
    m.el.querySelector('[data-desc-rapidos]').hidden = tipo === 'monto';
    entrada.value = '';
    if (tipo) entrada.focus();
    alCambiarValor();
  });
  m.el.querySelector('[data-desc-rapidos]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pct]'); if (b) { entrada.value = b.dataset.pct; alCambiarValor(); }
  });
  entrada.addEventListener('input', alCambiarValor);
  return () => {
    if (!tipo) return { tipo: null, valor: 0 };
    const crudoValor = String(entrada.value).replace(',', '.').replace('%', '').trim();
    const valor = tipo === 'monto' ? (aCentavos(crudoValor) || 0) : Math.min(100, Math.max(0, Number(crudoValor) || 0));
    return valor > 0 ? { tipo, valor } : { tipo: null, valor: 0 };
  };
}

function editarLinea(idLinea) {
  const l = S.ticket.lineas.find((x) => x.uid === idLinea);
  if (!l) return;
  let cantidad = l.cantidad;
  const m = abrirModal({
    titulo: l.nombre, ancho: 'ch',
    cuerpo: html`
      <p class="texto-3 chico mb-3">${[l.detalle, `${dinero(l.precio)} c/u`].filter(Boolean).join(' · ')}</p>
      <div class="fila-entre mb-3">
        <span class="etiqueta">Cantidad</span>
        <div class="paso-cant paso-grande">
          <button type="button" data-cant="-1" aria-label="Menos">${ico('minus', 18)}</button>
          <input class="num" data-cantidad inputmode="numeric" pattern="[0-9]*" value="${cantidad}" aria-label="Cantidad">
          <button type="button" data-cant="1" aria-label="Más">${ico('plus', 18)}</button>
        </div>
      </div>
      <div class="col" style="gap:12px">
        <span class="etiqueta">Descuento en este artículo</span>
        ${camposDescuento(l.descTipo, l.descValor)}
      </div>
      <div class="totales"><div class="gran-total"><span>Importe</span><span class="num" data-importe></span></div></div>`,
    pie: html`
      <button type="button" class="btn btn-peligro-suave izq" data-quitar>${ico('trash-2', 16)} Quitar</button>
      <button type="button" class="btn btn-sec" data-cerrar>Cancelar</button>
      <button type="button" class="btn btn-pri" data-aplicar>Aplicar</button>`,
  });
  const entradaCant = m.el.querySelector('[data-cantidad]');
  let leerDesc = () => ({ tipo: null, valor: 0 });
  const pintar = () => {
    const d = leerDesc();
    const desc = descuentoLinea({ precio: l.precio, cantidad, descTipo: d.tipo, descValor: d.valor });
    m.el.querySelector('[data-importe]').textContent = dinero(l.precio * cantidad - desc);
  };
  leerDesc = controlarDescuento(m, l.descTipo, pintar);
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cant]');
    if (b) { cantidad = Math.max(1, cantidad + Number(b.dataset.cant)); entradaCant.value = cantidad; pintar(); }
  });
  entradaCant.addEventListener('input', () => { cantidad = Math.max(1, Math.round(Number(entradaCant.value) || 1)); pintar(); });
  entradaCant.addEventListener('focus', () => entradaCant.select());
  m.el.querySelector('[data-quitar]').addEventListener('click', () => {
    S.ticket.lineas = S.ticket.lineas.filter((x) => x.uid !== l.uid);
    m.cerrar(); cambioTicket();
  });
  m.el.querySelector('[data-aplicar]').addEventListener('click', async () => {
    const d = leerDesc();
    const bruto = l.precio * cantidad;
    const desc = descuentoLinea({ precio: l.precio, cantidad, descTipo: d.tipo, descValor: d.valor });
    const cambio = d.tipo !== l.descTipo || d.valor !== l.descValor || cantidad !== l.cantidad;
    if (desc > 0 && cambio && !(await autorizarDescuento(bruto ? (desc / bruto) * 100 : 0))) return;
    l.cantidad = cantidad; l.descTipo = d.tipo; l.descValor = d.valor;
    m.cerrar(); cambioTicket();
  });
  pintar();
}

function abrirDescuentoGlobal() {
  const g = S.ticket.descuentoGlobal;
  const base = totales({ ...S.ticket, descuentoGlobal: null });
  const importe = S.ticket.lineas.reduce((s, l) => s + l.precio * l.cantidad - descuentoLinea(l), 0);
  const m = abrirModal({
    titulo: 'Descuento al ticket', ancho: 'ch',
    cuerpo: html`
      <p class="texto-3 chico mb-3">Se reparte entre todos los artículos del ticket.</p>
      <div class="col" style="gap:12px">${camposDescuento(g?.tipo || 'porcentaje', g?.valor || 0)}</div>
      <div class="totales">
        <div><span>Total sin descuento</span><span class="num">${dinero(base.total)}</span></div>
        <div class="gran-total"><span>Nuevo total</span><span class="num" data-nuevo></span></div>
      </div>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button>
              <button type="button" class="btn btn-pri" data-aplicar>Aplicar</button>`,
  });
  let leer = () => ({ tipo: null, valor: 0 });
  const pintar = () => {
    const d = leer();
    m.el.querySelector('[data-nuevo]').textContent = dinero(totales({ ...S.ticket, descuentoGlobal: d.tipo ? d : null }).total);
  };
  leer = controlarDescuento(m, g?.tipo || 'porcentaje', pintar);
  if (!g) m.el.querySelector('#desc-valor').value = '';
  m.el.querySelector('[data-aplicar]').addEventListener('click', async () => {
    const d = leer();
    if (d.tipo) {
      const pct = d.tipo === 'porcentaje' ? d.valor : (importe ? (Math.min(d.valor, importe) / importe) * 100 : 0);
      const igual = g && g.tipo === d.tipo && g.valor === d.valor;
      if (!igual && !(await autorizarDescuento(pct))) return;
    }
    S.ticket.descuentoGlobal = d.tipo ? d : null;
    m.cerrar(); cambioTicket();
  });
  pintar();
}

function abrirArticuloLibre() {
  const cfg = estado.config;
  const imp = cfg.impuesto_nombre || 'impuesto';
  const m = abrirModal({
    titulo: 'Artículo libre', ancho: 'ch',
    cuerpo: html`
      <p class="texto-3 chico mb-3">Para vender algo que no está en el catálogo. No descuenta existencias.</p>
      <form id="form-libre" class="col" style="gap:14px" autocomplete="off">
        <div class="campo"><label for="al-nombre">Descripción</label>
          <input class="entrada" id="al-nombre" name="nombre" maxlength="120" placeholder="Ej. Arreglo de bota" required></div>
        <div class="form-rejilla">
          <div class="campo"><label for="al-precio">Precio</label>
            <div class="con-prefijo dinero"><span class="prefijo">$</span>
              <input class="entrada entrada-g entrada-dinero" id="al-precio" name="precio" inputmode="decimal" placeholder="0.00" required></div></div>
          <div class="campo"><label for="al-cantidad">Cantidad</label>
            <input class="entrada entrada-g centro num" id="al-cantidad" name="cantidad" inputmode="numeric" pattern="[0-9]*" value="1"></div>
        </div>
        <label class="interruptor"><input type="checkbox" name="gravable" checked><span class="pista"></span>
          <span class="texto"><strong>Cobra ${imp}</strong><span>Desactive si el artículo está exento</span></span></label>
        <label class="interruptor"><input type="checkbox" name="incluye_impuesto" ${cfg.precios_incluyen_impuesto ? 'checked' : ''}><span class="pista"></span>
          <span class="texto"><strong>El precio ya incluye ${imp}</strong><span>Si no, se suma al cobrar</span></span></label>
      </form>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button>
              <button type="submit" form="form-libre" class="btn btn-pri">${ico('plus', 16)} Agregar al ticket</button>`,
  });
  m.el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = leerFormulario(e.target);
    const precio = aCentavos(d.precio);
    if (precio == null || precio < 0) { aviso('Escriba un precio válido.', 'alerta'); return; }
    S.ticket.lineas.push({
      uid: uid(), producto_id: null, nombre: d.nombre.trim() || 'Artículo', detalle: '', precio,
      cantidad: Math.max(1, Math.round(Number(d.cantidad) || 1)), gravable: d.gravable, incluye_impuesto: d.gravable && d.incluye_impuesto,
      descTipo: null, descValor: 0,
    });
    m.cerrar(); cambioTicket();
  });
}

// ── Tickets en espera ───────────────────────────────────────────────────────

function ponerEnEspera() {
  if (!S.ticket.lineas.length) return;
  const lista = enEspera();
  lista.unshift({ id: uid(), fecha: Date.now(), empleado: S.empleado.nombre, ticket: S.ticket });
  guardarEspera(lista.slice(0, 20));
  S.ticket = nuevoTicket();
  cerrarHoja(); cambioTicket();
  aviso('Ticket en espera. Recupérelo desde "En espera".', 'info');
}

function abrirEspera() {
  const pintarLista = () => {
    const lista = enEspera();
    return lista.length ? html`<div class="lista">${lista.map((e) => {
      const t = totales(e.ticket);
      return html`
        <div class="lista-item espera-item">
          <span class="crece">
            <span class="titulo">${t.articulos} artículo${t.articulos === 1 ? '' : 's'} · <span class="num">${dinero(t.total)}</span></span>
            <span class="sub corta" style="display:block">${fechaHora(e.fecha, zona(), { soloHora: true })} · ${e.empleado} · ${e.ticket.lineas.map((l) => l.nombre).slice(0, 2).join(', ')}${e.ticket.lineas.length > 2 ? '…' : ''}</span>
          </span>
          <button type="button" class="btn-icono" data-borrar="${e.id}" aria-label="Eliminar">${ico('trash-2', 18)}</button>
          <button type="button" class="btn btn-pri btn-ch" data-recuperar="${e.id}">Recuperar</button>
        </div>`;
    })}</div>` : vacio({ icono: 'pause', titulo: 'No hay tickets en espera', texto: 'Use "Poner en espera" para atender a otro cliente y retomar la venta después.' });
  };
  const m = abrirModal({
    titulo: 'Tickets en espera', ancho: 'm',
    cuerpo: html`<div class="tarjeta" data-lista>${pintarLista()}</div>`,
    pie: html`<button type="button" class="btn btn-pri" data-cerrar>Cerrar</button>`,
  });
  m.el.querySelector('[data-lista]').addEventListener('click', async (e) => {
    const rec = e.target.closest('[data-recuperar]'); const bor = e.target.closest('[data-borrar]');
    let lista = enEspera();
    if (rec) {
      const item = lista.find((x) => x.id === rec.dataset.recuperar);
      if (!item) return;
      lista = lista.filter((x) => x.id !== item.id);
      if (S.ticket.lineas.length) lista.unshift({ id: uid(), fecha: Date.now(), empleado: S.empleado.nombre, ticket: S.ticket });
      guardarEspera(lista);
      S.ticket = { ...nuevoTicket(), ...item.ticket };
      m.cerrar(); cambioTicket(); abrirHoja();
    } else if (bor) {
      if (!(await confirmar({ titulo: '¿Eliminar ticket en espera?', mensaje: 'Los artículos de ese ticket se perderán.', textoSi: 'Eliminar', peligro: true }))) return;
      guardarEspera(enEspera().filter((x) => x.id !== bor.dataset.borrar));
      m.el.querySelector('[data-lista]').innerHTML = pintarLista().toString();
      pintarTicket();
    }
  });
}

// ── Eventos de la pantalla de venta ─────────────────────────────────────────

async function alClic(e) {
  const prod = e.target.closest('[data-prod]');
  if (prod) { const p = productoPorId(prod.dataset.prod); if (p) agregarProducto(p); return; }
  const cat = e.target.closest('[data-categoria]');
  if (cat) { S.categoria = cat.dataset.categoria; pintarChips(); pintarRejilla(); app.querySelector('[data-rejilla]').scrollTop = 0; return; }
  const b = e.target.closest('[data-accion]');
  if (!b || b.disabled) return;
  const linea = b.dataset.uid ? S.ticket.lineas.find((l) => l.uid === b.dataset.uid) : null;
  switch (b.dataset.accion) {
    case 'menu': abrirMenu(); break;
    case 'cajero': bloquear(); break;
    case 'escanear':
      abrirEscaner({ titulo: 'Escanear producto', continuo: true, ayuda: 'Apunte al código; puede escanear varios seguidos', alLeer: (c) => { agregarPorCodigo(c); return false; } });
      break;
    case 'libre': abrirArticuloLibre(); break;
    case 'ver-ticket': abrirHoja(); break;
    case 'cerrar-ticket': cerrarHoja(); break;
    case 'mas': if (linea) { linea.cantidad += 1; cambioTicket(); } break;
    case 'menos':
      if (linea) {
        if (linea.cantidad > 1) linea.cantidad -= 1; else S.ticket.lineas = S.ticket.lineas.filter((l) => l !== linea);
        cambioTicket();
      }
      break;
    case 'editar-linea': editarLinea(b.dataset.uid); break;
    case 'descuento': abrirDescuentoGlobal(); break;
    case 'pausar': ponerEnEspera(); break;
    case 'espera': abrirEspera(); break;
    case 'cancelar':
      if (await confirmar({ titulo: '¿Cancelar la venta?', mensaje: 'Se quitarán todos los artículos del ticket.', textoSi: 'Cancelar venta', textoNo: 'Seguir vendiendo', peligro: true })) {
        S.ticket = nuevoTicket(); cerrarHoja(); cambioTicket();
      }
      break;
    case 'cobrar': abrirCobro(); break;
    default:
  }
}

function atajos(e) {
  if (pantalla !== 'venta' || hayModal()) return;
  if (e.key === 'F2') { e.preventDefault(); app.querySelector('#buscar').focus(); app.querySelector('#buscar').select(); }
  else if (e.key === 'F9') { e.preventDefault(); abrirCobro(); }
  else if (e.key === 'F4') { e.preventDefault(); abrirArticuloLibre(); }
}

window.addEventListener('beforeunload', () => clearInterval(reloj));
