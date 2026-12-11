// Arranque común de las tres aplicaciones: pantalla de carga, inicio de sesión,
// configuración inicial de la tienda y verificación de permisos.
import { html, ico, montar, marca, conCarga, leerFormulario, aviso, registrarSW } from './ui.js';
import {
  observarSesion, tiendaInstalada, entrar, salir, instalar, restablecerContrasena, iniciarCatalogo, traducirErrorAuth, CONFIG_DEFECTO, estado,
} from './datos.js';

const APPS = {
  backoffice: { nombre: 'Backoffice', lema: html`Toda la tienda, <em>bajo control</em>.`, texto: 'Productos, existencias, ventas, cajas y reportes de Rancho Sofía en un solo lugar.' },
  app: { nombre: 'App del gerente', lema: html`Su tienda, <em>en el bolsillo</em>.`, texto: 'Registre productos, escanee códigos y revise las ventas desde su teléfono.' },
  caja: { nombre: 'Caja', lema: html`Cobrar es <em>rápido y sencillo</em>.`, texto: 'Caja registradora para atender a los clientes de Rancho Sofía.' },
};

const pantallaCarga = (texto = 'Cargando…') => html`
  <div class="pantalla-carga"><div class="centro-carga">
    <img src="/compartido/img/emblema.svg" alt="">
    <div class="chico" style="letter-spacing:.12em;text-transform:uppercase">${texto}</div>
  </div></div>`;

function marco(app, contenido) {
  const a = APPS[app];
  return html`
    <div class="acceso">
      <aside class="acceso-lado">
        ${marca({ sub: a.nombre, clara: true, tam: 46 })}
        <div class="acceso-lema"><h1>${a.lema}</h1><p>${a.texto}</p></div>
        <div class="acceso-pie">Rancho Sofía · Tienda vaquera · Leamington, Ontario</div>
      </aside>
      <main class="acceso-form"><div class="acceso-caja">
        <div class="acceso-movil-marca">${marca({ sub: a.nombre, tam: 46 })}</div>
        ${contenido}
      </div></main>
    </div>`;
}

/**
 * Arranca una aplicación.
 * opciones: { raiz, app: 'backoffice'|'app'|'caja', roles: ['gerente'], alEntrar({ usuario, perfil }) }
 */
export function iniciarApp({ raiz, app, roles, alEntrar }) {
  registrarSW();
  let instalando = false; let dentro = false;
  montar(raiz, pantallaCarga());

  const mostrarLogin = (mensaje = '') => {
    montar(raiz, marco(app, html`
      <h2>Iniciar sesión</h2>
      <p class="sub">${app === 'caja' ? 'Entre con la cuenta de esta caja.' : 'Entre con su cuenta de gerente.'}</p>
      <form data-login>
        ${mensaje ? html`<div class="nota-form">${ico('info', 16)}<span>${mensaje}</span></div>` : ''}
        <div class="campo"><label for="lg-email">Correo electrónico</label>
          <input class="entrada entrada-g" id="lg-email" name="email" type="email" autocomplete="username" required placeholder="nombre@correo.com"></div>
        <div class="campo"><label for="lg-pass">Contraseña</label>
          <input class="entrada entrada-g" id="lg-pass" name="contrasena" type="password" autocomplete="current-password" required placeholder="••••••••"></div>
        <div class="error-form" data-error hidden></div>
        <button class="btn btn-pri btn-g btn-bloque">Entrar</button>
        <button type="button" class="enlace chico" data-olvido style="align-self:center">¿Olvidó su contraseña?</button>
      </form>`));
    const form = raiz.querySelector('[data-login]');
    const error = raiz.querySelector('[data-error]');
    const mostrarError = (t) => { error.hidden = false; error.innerHTML = html`${ico('circle-alert', 16)}<span>${t}</span>`.toString(); };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const boton = form.querySelector('button.btn-pri');
      const d = leerFormulario(form);
      error.hidden = true;
      boton.classList.add('cargando'); boton.disabled = true;
      try { await entrar(d.email, d.contrasena); }
      catch (err) { mostrarError(traducirErrorAuth(err)); boton.classList.remove('cargando'); boton.disabled = false; }
    });
    raiz.querySelector('[data-olvido]').addEventListener('click', async () => {
      const email = form.email.value.trim();
      if (!email) { mostrarError('Escriba su correo y vuelva a tocar "¿Olvidó su contraseña?".'); form.email.focus(); return; }
      try { await restablecerContrasena(email); aviso('Le enviamos un correo para restablecer su contraseña.', 'info', 6000); }
      catch (err) { mostrarError(traducirErrorAuth(err)); }
    });
  };

  const mostrarInstalacion = () => {
    const datos = { tienda: { ...CONFIG_DEFECTO } };
    const paso1 = () => {
      montar(raiz, marco(app, html`
        <div class="indicador-pasos"><i class="hecho"></i><i></i></div>
        <h2>Bienvenido a Rancho Sofía</h2>
        <p class="sub">Vamos a preparar su punto de venta. Primero, los datos de la tienda (aparecen en los recibos).</p>
        <form data-paso1>
          <div class="campo"><label for="in-nombre">Nombre de la tienda</label>
            <input class="entrada" id="in-nombre" name="nombre" required value="${datos.tienda.nombre}"></div>
          <div class="campo"><label for="in-dir">Dirección</label>
            <input class="entrada" id="in-dir" name="direccion" value="${datos.tienda.direccion}" placeholder="Calle y número"></div>
          <div class="form-rejilla">
            <div class="campo"><label for="in-ciudad">Ciudad</label>
              <input class="entrada" id="in-ciudad" name="ciudad" value="${datos.tienda.ciudad}"></div>
            <div class="campo"><label for="in-tel">Teléfono</label>
              <input class="entrada" id="in-tel" name="telefono" type="tel" value="${datos.tienda.telefono}" placeholder="519-000-0000"></div>
            <div class="campo"><label for="in-hst">Número de HST <span class="texto-3">(opcional)</span></label>
              <input class="entrada" id="in-hst" name="num_fiscal" value="${datos.tienda.num_fiscal}" placeholder="123456789 RT0001"></div>
            <div class="campo"><label for="in-tasa">Impuesto HST (%)</label>
              <input class="entrada" id="in-tasa" name="tasa" inputmode="decimal" value="${datos.tienda.impuesto_bp / 100}"></div>
          </div>
          <button class="btn btn-pri btn-g btn-bloque">Continuar ${ico('chevron-right', 18)}</button>
        </form>`));
      raiz.querySelector('[data-paso1]').addEventListener('submit', (e) => {
        e.preventDefault();
        const d = leerFormulario(e.target);
        const tasa = Number(String(d.tasa).replace(',', '.'));
        Object.assign(datos.tienda, d, { impuesto_bp: Number.isFinite(tasa) ? Math.round(tasa * 100) : 1300 });
        delete datos.tienda.tasa;
        paso2();
      });
    };
    const paso2 = () => {
      montar(raiz, marco(app, html`
        <div class="indicador-pasos"><i class="hecho"></i><i class="hecho"></i></div>
        <h2>Su cuenta de gerente</h2>
        <p class="sub">Con esta cuenta entrará al Backoffice y a la App. El PIN es para operar la caja y autorizar devoluciones.</p>
        <form data-paso2>
          <div class="campo"><label for="in-quien">Su nombre</label>
            <input class="entrada" id="in-quien" name="nombre" required autocomplete="name" value="${datos.nombre || ''}"></div>
          <div class="campo"><label for="in-email">Correo electrónico</label>
            <input class="entrada" id="in-email" name="email" type="email" required autocomplete="username" value="${datos.email || ''}"></div>
          <div class="form-rejilla">
            <div class="campo"><label for="in-pass">Contraseña</label>
              <input class="entrada" id="in-pass" name="contrasena" type="password" required minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres"></div>
            <div class="campo"><label for="in-pin">PIN de caja</label>
              <input class="entrada" id="in-pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" required maxlength="6" autocomplete="off" placeholder="4 a 6 dígitos"></div>
          </div>
          <label class="interruptor"><input type="checkbox" name="ejemplos"><span class="pista"></span>
            <span class="texto"><strong>Cargar productos de ejemplo</strong><span>Botas, sombreros y cinturones para probar el sistema</span></span></label>
          <div class="error-form" data-error hidden></div>
          <div class="fila">
            <button type="button" class="btn btn-sec btn-g" data-atras>${ico('chevron-left', 18)} Atrás</button>
            <button class="btn btn-pri btn-g crece">Crear mi tienda</button>
          </div>
        </form>`));
      const form = raiz.querySelector('[data-paso2]');
      raiz.querySelector('[data-atras]').addEventListener('click', () => { Object.assign(datos, leerFormulario(form)); paso1(); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const d = leerFormulario(form);
        const error = raiz.querySelector('[data-error]');
        const boton = form.querySelector('.btn-pri');
        error.hidden = true; boton.classList.add('cargando'); boton.disabled = true;
        instalando = true;
        try {
          const perfil = await instalar({ ...d, tienda: datos.tienda });
          instalando = false;
          await entrarALaApp({ usuario: estado.usuario, perfil });
        } catch (err) {
          instalando = false;
          error.hidden = false;
          error.innerHTML = html`${ico('circle-alert', 16)}<span>${traducirErrorAuth(err)}</span>`.toString();
          boton.classList.remove('cargando'); boton.disabled = false;
        }
      });
    };
    paso1();
  };

  const mostrarSinAcceso = (titulo, texto, enlace = null) => {
    montar(raiz, marco(app, html`
      <h2>${titulo}</h2>
      <p class="sub">${texto}</p>
      <div class="col">
        ${enlace ? html`<a class="btn btn-pri btn-g" href="${enlace.url}">${enlace.texto}</a>` : ''}
        <button class="btn btn-sec btn-g" data-salir>${ico('log-out', 18)} Cerrar sesión</button>
      </div>`));
    raiz.querySelector('[data-salir]').addEventListener('click', () => salir());
  };

  async function entrarALaApp(sesion) {
    if (dentro) return;
    dentro = true;
    montar(raiz, pantallaCarga('Preparando la tienda…'));
    await iniciarCatalogo();
    alEntrar(sesion);
  }

  observarSesion(async (sesion) => {
    if (instalando) return;
    if (!sesion) {
      if (dentro) { location.reload(); return; }
      let instalada = true;
      try { instalada = await tiendaInstalada(); } catch (e) { console.warn(e); }
      if (instalada) mostrarLogin();
      else if (app === 'caja') mostrarLogin('La tienda aún no está configurada. Abra primero el Backoffice para crear la cuenta del gerente.');
      else mostrarInstalacion();
      return;
    }
    const { perfil } = sesion;
    if (!perfil) {
      let instalada = true;
      try { instalada = await tiendaInstalada(); } catch { /* sin conexión */ }
      if (!instalada && app !== 'caja') { await salir(); return; }
      mostrarSinAcceso('Cuenta sin acceso', 'Esta cuenta no tiene permiso para entrar a Rancho Sofía. Pida al gerente que le dé acceso.');
      return;
    }
    if (!perfil.activo) { mostrarSinAcceso('Cuenta desactivada', 'El gerente desactivó esta cuenta.'); return; }
    if (!roles.includes(perfil.rol)) {
      mostrarSinAcceso('Esta cuenta es de caja', 'Con esta cuenta solo se puede usar la caja registradora.', { url: '/caja/', texto: 'Ir a la Caja' });
      return;
    }
    await entrarALaApp(sesion);
  });
}
