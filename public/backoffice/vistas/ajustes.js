// Ajustes: datos de la tienda, impuestos, empleados (PIN), cuentas de acceso y respaldo.
import { html, ico, montar, abrirModal, aviso, avisarError, conCarga, leerFormulario, descargar, iniciales, insignia, cargando, instalarApp } from '../../compartido/ui.js';
import {
  estado, alCambiar, guardarConfig, guardarEmpleado, listarCuentas, crearCuenta, actualizarCuenta, exportarTodo, nombreCategoria, ErrorPOS,
} from '../../compartido/datos.js';
import { aCsv, aCampo } from '../../compartido/calculos.js';

const SECCIONES = [
  ['tienda', 'Tienda y recibo', 'store'], ['ventas', 'Impuestos y ventas', 'percent'], ['empleados', 'Empleados y PIN', 'users'],
  ['accesos', 'Cuentas de acceso', 'key-round'], ['apps', 'Aplicaciones', 'monitor-smartphone'], ['datos', 'Respaldo y datos', 'database'],
];

export function vista(el) {
  let seccion = 'tienda';
  let bajas = [];
  montar(el, html`
    <div class="ajustes-rejilla">
      <nav class="ajustes-menu" data-menu>${SECCIONES.map(([k, n, i]) => html`<button type="button" data-v="${k}" class="${k === seccion ? 'activo' : ''}">${ico(i, 17)} ${n}</button>`)}</nav>
      <div class="ajustes-panel" data-panel></div>
    </div>`);
  const panel = el.querySelector('[data-panel]');
  const pintar = () => {
    bajas.forEach((b) => b()); bajas = [];
    el.querySelectorAll('[data-menu] button').forEach((b) => b.classList.toggle('activo', b.dataset.v === seccion));
    ({ tienda, ventas, empleados, accesos, apps, datos })[seccion](panel, bajas);
  };
  el.querySelector('[data-menu]').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { seccion = b.dataset.v; pintar(); } });
  pintar();
  return () => bajas.forEach((b) => b());
}

const guardarForm = (form, transformar = (d) => d) => form.addEventListener('submit', (e) => {
  e.preventDefault();
  conCarga(form.querySelector('[type=submit]'), async () => { await guardarConfig(transformar(leerFormulario(form))); aviso('Ajustes guardados'); });
});

function tienda(panel) {
  const c = estado.config;
  montar(panel, html`<form class="tarjeta"><div class="tarjeta-cuerpo">
    <h3>Datos de la tienda</h3><p class="texto-3 chico">Aparecen en el encabezado de los recibos.</p>
    <div class="form-rejilla">
      <div class="campo"><label for="aj-nombre">Nombre</label><input class="entrada" id="aj-nombre" name="nombre" value="${c.nombre}" required></div>
      <div class="campo"><label for="aj-giro">Giro</label><input class="entrada" id="aj-giro" name="giro" value="${c.giro}"></div>
      <div class="campo ancho"><label for="aj-dir">Dirección</label><input class="entrada" id="aj-dir" name="direccion" value="${c.direccion}" placeholder="Calle y número"></div>
      <div class="campo"><label for="aj-ciudad">Ciudad</label><input class="entrada" id="aj-ciudad" name="ciudad" value="${c.ciudad}"></div>
      <div class="campo"><label for="aj-tel">Teléfono</label><input class="entrada" id="aj-tel" name="telefono" value="${c.telefono}"></div>
      <div class="campo ancho"><label for="aj-fiscal">Número de registro de ${c.impuesto_nombre}</label><input class="entrada" id="aj-fiscal" name="num_fiscal" value="${c.num_fiscal}" placeholder="123456789 RT0001"></div>
    </div>
    <h3 class="mt-2">Pie del recibo</h3>
    <div class="campo"><label for="aj-pie">Mensaje de despedida</label><input class="entrada" id="aj-pie" name="recibo_pie" value="${c.recibo_pie}" maxlength="120"></div>
    <div class="campo"><label for="aj-pol">Política de cambios y devoluciones</label><textarea class="entrada" id="aj-pol" name="recibo_politica" maxlength="280">${c.recibo_politica}</textarea></div>
    <div><button type="submit" class="btn btn-pri">${ico('check', 16)} Guardar cambios</button></div>
  </div></form>`);
  guardarForm(panel.querySelector('form'));
}

function ventas(panel) {
  const c = estado.config;
  montar(panel, html`<form class="tarjeta"><div class="tarjeta-cuerpo">
    <h3>Impuestos</h3><p class="texto-3 chico">En Ontario el HST es de 13 %. Cada producto puede marcarse como exento.</p>
    <div class="form-rejilla">
      <div class="campo"><label for="aj-imp">Nombre del impuesto</label><input class="entrada" id="aj-imp" name="impuesto_nombre" value="${c.impuesto_nombre}" maxlength="12" required></div>
      <div class="campo"><label for="aj-tasa">Tasa (%)</label><input class="entrada" id="aj-tasa" name="tasa" inputmode="decimal" value="${c.impuesto_bp / 100}" required></div>
    </div>
    <label class="interruptor"><input type="checkbox" name="precios_incluyen_impuesto" ${c.precios_incluyen_impuesto ? 'checked' : ''}><span class="pista"></span>
      <span class="texto"><strong>Los precios nuevos ya incluyen ${c.impuesto_nombre}</strong><span>Valor inicial al registrar un producto (se puede cambiar en cada uno)</span></span></label>
    <h3 class="mt-2">Cobro</h3>
    <label class="interruptor"><input type="checkbox" name="redondeo_efectivo" ${c.redondeo_efectivo !== false ? 'checked' : ''}><span class="pista"></span>
      <span class="texto"><strong>Redondear el efectivo a 5 centavos</strong><span>Regla canadiense: solo aplica a pagos en efectivo</span></span></label>
    <label class="interruptor"><input type="checkbox" name="recibo_auto" ${c.recibo_auto !== false ? 'checked' : ''}><span class="pista"></span>
      <span class="texto"><strong>Imprimir el recibo al confirmar el cobro</strong><span>La caja lo manda a la impresora sin tener que tocar «Imprimir recibo»</span></span></label>
    <div class="form-rejilla">
      <div class="campo"><label for="aj-desc">Descuento máximo del cajero (%)</label><input class="entrada" id="aj-desc" name="descuento_max_cajero" inputmode="numeric" value="${c.descuento_max_cajero}">
        <span class="ayuda">Arriba de este porcentaje se pide el PIN de un gerente.</span></div>
      <div class="campo"><label for="aj-min">Aviso de stock bajo (piezas)</label><input class="entrada" id="aj-min" name="stock_minimo_defecto" inputmode="numeric" value="${c.stock_minimo_defecto}">
        <span class="ayuda">Mínimo sugerido al registrar productos nuevos.</span></div>
    </div>
    <div><button type="submit" class="btn btn-pri">${ico('check', 16)} Guardar cambios</button></div>
  </div></form>`);
  guardarForm(panel.querySelector('form'), (d) => {
    const tasa = Number(String(d.tasa).replace(',', '.'));
    if (!Number.isFinite(tasa) || tasa < 0 || tasa > 50) throw new ErrorPOS('Escriba una tasa de impuesto válida.');
    const { tasa: _t, ...resto } = d;
    return { ...resto, impuesto_bp: Math.round(tasa * 100) };
  });
}

function empleados(panel, bajas) {
  const pintar = () => {
    montar(panel, html`<section class="tarjeta"><div class="tarjeta-cuerpo">
      <div class="fila-entre"><div><h3>Empleados</h3><p class="texto-3 chico">Cada persona entra a la caja con su PIN. Los gerentes autorizan devoluciones y descuentos altos.</p></div>
        <button type="button" class="btn btn-pri" data-nuevo>${ico('plus', 16)} Agregar</button></div>
      <div>${estado.empleados.map((e) => html`<div class="persona">
        <div class="avatar">${iniciales(e.nombre)}</div>
        <div class="crece"><div class="fuerte">${e.nombre}</div><div class="chico texto-3">${e.rol === 'gerente' ? 'Gerente' : 'Cajero'}</div></div>
        ${e.activo ? insignia('Activo', 'ok') : insignia('Inactivo', 'neutro')}
        <button type="button" class="btn btn-sec btn-ch" data-editar="${e.id}">${ico('pencil', 14)} Editar</button>
      </div>`)}</div>
    </div></section>`);
  };
  panel.onclick = (e) => {
    if (e.target.closest('[data-nuevo]')) formEmpleado(null);
    const ed = e.target.closest('[data-editar]');
    if (ed) formEmpleado(estado.empleados.find((x) => x.id === ed.dataset.editar));
  };
  bajas.push(alCambiar('empleados', pintar), () => { panel.onclick = null; });
  pintar();
}

function formEmpleado(emp) {
  const m = abrirModal({
    titulo: emp ? 'Editar empleado' : 'Nuevo empleado', ancho: 'ch',
    cuerpo: html`<form id="form-emp" class="col" style="gap:14px" autocomplete="off">
      <div class="campo"><label for="em-nombre">Nombre</label><input class="entrada" id="em-nombre" name="nombre" value="${emp?.nombre || ''}" required maxlength="60"></div>
      <div class="campo"><label for="em-rol">Puesto</label><select class="entrada" id="em-rol" name="rol">
        <option value="cajero" ${emp?.rol !== 'gerente' ? 'selected' : ''}>Cajero</option><option value="gerente" ${emp?.rol === 'gerente' ? 'selected' : ''}>Gerente</option></select></div>
      <div class="campo"><label for="em-pin">${emp ? 'Nuevo PIN (deje vacío para no cambiarlo)' : 'PIN de caja'}</label>
        <input class="entrada" id="em-pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" placeholder="4 a 6 dígitos" autocomplete="new-password" ${emp ? '' : 'required'}></div>
      ${emp ? html`<label class="interruptor"><input type="checkbox" name="activo" ${emp.activo ? 'checked' : ''}><span class="pista"></span>
        <span class="texto"><strong>Activo</strong><span>Puede entrar a la caja</span></span></label>` : ''}
    </form>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button><button type="submit" form="form-emp" class="btn btn-pri">Guardar</button>`,
  });
  m.el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = leerFormulario(e.target);
    conCarga(m.el.querySelector('.btn-pri'), async () => {
      await guardarEmpleado(emp?.id || null, { nombre: d.nombre, rol: d.rol, pin: d.pin || null, activo: emp ? d.activo : true });
      aviso(emp ? 'Empleado actualizado' : 'Empleado agregado'); m.cerrar();
    });
  });
}

function accesos(panel, bajas) {
  let cuentas = null;
  const pintar = () => {
    montar(panel, html`<section class="tarjeta"><div class="tarjeta-cuerpo">
      <div class="fila-entre"><div><h3>Cuentas de acceso</h3><p class="texto-3 chico">Correo y contraseña para entrar a las aplicaciones. Use una cuenta de <strong>caja</strong> en cada dispositivo de cobro: solo puede vender.</p></div>
        <button type="button" class="btn btn-pri" data-nueva>${ico('plus', 16)} Nueva cuenta</button></div>
      ${cuentas ? html`<div>${cuentas.map((c) => html`<div class="persona">
          <div class="avatar">${ico(c.rol === 'gerente' ? 'shield-check' : 'monitor', 17)}</div>
          <div class="crece"><div class="fuerte">${c.nombre}${c.id === estado.usuario?.uid ? html` <span class="texto-3 chico">(usted)</span>` : ''}</div><div class="chico texto-3 corta">${c.email}</div></div>
          ${insignia(c.rol === 'gerente' ? 'Gerente' : 'Caja', c.rol === 'gerente' ? 'oro' : 'info')}
          ${c.activo ? '' : insignia('Desactivada', 'peligro')}
          ${c.id === estado.usuario?.uid ? '' : html`<button type="button" class="btn btn-sec btn-ch" data-alternar="${c.id}">${c.activo ? 'Desactivar' : 'Reactivar'}</button>`}
        </div>`)}</div>` : cargando()}
    </div></section>`);
  };
  const cargar = async () => { try { cuentas = await listarCuentas(); } catch (e) { avisarError(e); cuentas = []; } pintar(); };
  panel.onclick = async (e) => {
    if (e.target.closest('[data-nueva]')) { formCuenta(cargar); return; }
    const al = e.target.closest('[data-alternar]');
    const c = al && cuentas.find((x) => x.id === al.dataset.alternar);
    if (c) await conCarga(al, async () => { await actualizarCuenta(c.id, { activo: !c.activo }); aviso(c.activo ? 'Cuenta desactivada' : 'Cuenta reactivada'); await cargar(); });
  };
  bajas.push(() => { panel.onclick = null; });
  pintar(); cargar();
}

function formCuenta(alTerminar) {
  const m = abrirModal({
    titulo: 'Nueva cuenta de acceso', ancho: 'ch',
    cuerpo: html`<form id="form-cuenta" class="col" style="gap:14px" autocomplete="off">
      <div class="campo"><label for="ct-rol">Tipo de cuenta</label><select class="entrada" id="ct-rol" name="rol">
        <option value="caja">Caja — solo cobrar (para el dispositivo de la caja)</option><option value="gerente">Gerente — acceso total</option></select></div>
      <div class="campo"><label for="ct-nombre">Nombre</label><input class="entrada" id="ct-nombre" name="nombre" required maxlength="60" placeholder="Ej. Caja 1 o nombre de la persona"></div>
      <div class="campo"><label for="ct-email">Correo electrónico</label><input class="entrada" id="ct-email" name="email" type="email" required placeholder="caja1@sutienda.com" autocomplete="off">
        <span class="ayuda">Es el usuario para iniciar sesión. Para una caja puede ser un correo de la tienda.</span></div>
      <div class="campo"><label for="ct-pass">Contraseña</label><input class="entrada" id="ct-pass" name="contrasena" type="text" required minlength="8" placeholder="Mínimo 8 caracteres" autocomplete="off"></div>
    </form>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button><button type="submit" form="form-cuenta" class="btn btn-pri">Crear cuenta</button>`,
  });
  m.el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    conCarga(m.el.querySelector('.btn-pri'), async () => { await crearCuenta(leerFormulario(e.target)); aviso('Cuenta creada'); m.cerrar(); alTerminar(); });
  });
}

function apps(panel) {
  const base = location.origin;
  const app = (clave, nombre, texto, ruta) => html`<div class="enlace-app">
    <img src="/compartido/img/${clave}-192.png" alt="">
    <div class="crece"><div class="fuerte">${nombre}</div><div class="chico texto-3">${texto}</div><code>${base}${ruta}</code></div>
    <div class="acciones-app"><a class="btn btn-sec btn-ch" href="${ruta}" target="_blank" rel="noopener">${ico('external-link', 14)} Abrir</a>
      <button type="button" class="btn btn-fantasma btn-ch" data-copiar="${base}${ruta}">${ico('copy', 14)} Copiar</button></div>
  </div>`;
  montar(panel, html`<section class="tarjeta"><div class="tarjeta-cuerpo">
    <h3>Las tres aplicaciones</h3>
    <p class="texto-3 chico">Abra cada enlace en el dispositivo donde la va a usar y elija <strong>Instalar</strong> en el navegador (Chrome o Edge; en iPhone: Safari → Compartir → “Agregar a inicio”).</p>
    ${app('backoffice', 'Backoffice', 'Computadora del gerente: productos, inventario, reportes y ajustes.', '/backoffice/')}
    ${app('caja', 'Caja', 'Computadora o tableta de cobro, para los empleados.', '/caja/')}
    ${app('app', 'App del gerente', 'Teléfono del gerente: productos, escáner y ventas.', '/app/')}
    <div><button type="button" class="btn btn-pri" data-instalar>${ico('download', 16)} Instalar el Backoffice en esta computadora</button></div>
  </div></section>`);
  panel.querySelector('[data-instalar]').addEventListener('click', () => instalarApp('el Backoffice'));
  panel.onclick = (e) => {
    const b = e.target.closest('[data-copiar]');
    if (b) navigator.clipboard?.writeText(b.dataset.copiar).then(() => aviso('Enlace copiado'), () => aviso('No se pudo copiar', 'error'));
  };
}

function datos(panel) {
  montar(panel, html`<section class="tarjeta"><div class="tarjeta-cuerpo">
    <h3>Respaldo y datos</h3>
    <p class="texto-3 chico">Sus datos se guardan en la nube (Firebase) y se sincronizan entre las tres aplicaciones. Aquí puede descargar una copia.</p>
    <div class="persona"><div class="avatar">${ico('database', 17)}</div>
      <div class="crece"><div class="fuerte">Respaldo completo</div><div class="chico texto-3">Productos, ventas, cortes e inventario en un archivo JSON.</div></div>
      <button type="button" class="btn btn-sec" data-respaldo>${ico('download', 16)} Descargar</button></div>
    <div class="persona"><div class="avatar">${ico('tags', 17)}</div>
      <div class="crece"><div class="fuerte">Lista de productos</div><div class="chico texto-3">Archivo CSV para abrir en Excel.</div></div>
      <button type="button" class="btn btn-sec" data-productos>${ico('download', 16)} Descargar</button></div>
    <div class="nota-form">${ico('info', 16)}<span>Para importar productos desde Excel vaya a <a href="#/productos">Productos → Importar</a>. Las ventas se exportan desde <a href="#/ventas">Transacciones</a>.</span></div>
  </div></section>`);
  panel.querySelector('[data-respaldo]').addEventListener('click', (e) => conCarga(e.currentTarget, async () => {
    const todo = await exportarTodo();
    descargar(`respaldo_rancho_sofia_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(todo, null, 1), 'application/json');
  }));
  panel.querySelector('[data-productos]').addEventListener('click', () => descargar('productos_rancho_sofia.csv', aCsv(
    ['sku', 'nombre', 'detalle', 'categoria', 'precio', 'costo', 'existencia', 'codigo_barras', 'activo'],
    estado.productos.map((p) => [p.sku, p.nombre, p.detalle || '', nombreCategoria(p.categoria_id), aCampo(p.precio), aCampo(p.costo || 0), p.stock ?? '', p.codigo || '', p.activo ? 'si' : 'no']))));
}
