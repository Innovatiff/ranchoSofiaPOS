// Componentes con datos, compartidos por Backoffice, Caja y App del gerente:
// foto de producto, formulario de producto, ajuste de existencias, detalle de venta,
// devoluciones, PIN de autorización y escáner con cámara.
import {
  html, ico, abrirModal, confirmar, aviso, avisarError, conCarga, leerFormulario, insignia, iniciales, pitido, crear, pedirTexto,
} from './ui.js';
import {
  estado, tasaBp, zona, esGerente, guardarProducto, eliminarProducto, ajustarStock, guardarFoto, quitarFoto, obtenerFoto,
  siguienteSku, buscarPorCodigo, nombreCategoria, devolverVenta, disponibleParaDevolver, obtenerVenta, verificarPin,
  guardarCategoria, ErrorPOS,
} from './datos.js';
import {
  aCentavos, aCampo, dinero, precioNeto, precioFinal, margen, estadoStock, fechaHora, METODOS, redondearEfectivo,
} from './calculos.js';
import { imprimirRecibo } from './recibo.js';
import { iniciarEscaner } from './escaner.js';

// ── Foto / miniatura de producto ────────────────────────────────────────────

/** Miniatura del producto: foto si existe, si no sus iniciales sobre cuero. */
export const fotoProducto = (p, tam = 42) => html`
  <div class="mini-foto" style="--tam:${tam}px" ${p.foto_v ? html`data-foto="${p.id}" data-v="${p.foto_v}"` : ''}>${iniciales(p.nombre)}</div>`;

/** Carga (de forma diferida) las fotos de los elementos [data-foto] dentro de `raiz`. */
export function hidratarFotos(raiz = document) {
  const pendientes = raiz.querySelectorAll('[data-foto]:not([data-ok])');
  if (!pendientes.length) return;
  const poner = async (el) => {
    el.dataset.ok = '1';
    const data = await obtenerFoto(el.dataset.foto, Number(el.dataset.v));
    if (data) { el.style.backgroundImage = `url(${data})`; el.classList.add('con-foto'); }
  };
  if (!('IntersectionObserver' in window)) { pendientes.forEach(poner); return; }
  const obs = new IntersectionObserver((entradas) => {
    for (const e of entradas) if (e.isIntersecting) { obs.unobserve(e.target); poner(e.target); }
  }, { rootMargin: '200px' });
  pendientes.forEach((el) => obs.observe(el));
}

/** Reduce una imagen (archivo o foto de cámara) a una miniatura JPEG cuadrada. */
export async function reducirImagen(archivo, lado = 420, calidad = 0.72) {
  const mapa = await createImageBitmap(archivo, { imageOrientation: 'from-image' }).catch(() => null);
  if (!mapa) throw new ErrorPOS('No se pudo leer la imagen.');
  const corte = Math.min(mapa.width, mapa.height);
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = Math.min(lado, corte);
  const ctx = lienzo.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(mapa, (mapa.width - corte) / 2, (mapa.height - corte) / 2, corte, corte, 0, 0, lienzo.width, lienzo.height);
  return lienzo.toDataURL('image/jpeg', calidad);
}

export function insigniaStock(p) {
  const e = estadoStock(p);
  if (e === 'sin_control') return insignia('Sin control', 'neutro');
  if (e === 'agotado') return insignia('Agotado', 'peligro', 'circle-x');
  if (e === 'bajo') return insignia(`Quedan ${p.stock}`, 'alerta', 'triangle-alert');
  return insignia(`${p.stock} en existencia`, 'ok');
}

// ── Escáner con cámara ──────────────────────────────────────────────────────

/**
 * Abre la cámara para leer un código. alLeer(codigo) puede devolver false para seguir escaneando.
 * continuo: no se cierra después de cada lectura.
 */
export function abrirEscaner({ titulo = 'Escanear código', alLeer, continuo = false, ayuda = 'Apunte la cámara al código de barras' }) {
  let control = null;
  const m = abrirModal({
    titulo, ancho: 'm', clase: 'modal-escaner',
    cuerpo: html`
      <div class="escaner">
        <video playsinline muted></video>
        <div class="mira"></div>
        <button type="button" class="btn-icono linterna" data-linterna hidden aria-label="Linterna">${ico('flashlight', 20)}</button>
        <div class="estado" data-estado>Abriendo cámara…</div>
      </div>
      <form class="fila mt-2" data-manual>
        <div class="con-prefijo crece"><span class="prefijo">${ico('keyboard', 16)}</span>
          <input class="entrada" name="codigo" placeholder="O escriba el código" autocomplete="off" inputmode="text"></div>
        <button class="btn btn-sec">Buscar</button>
      </form>`,
    alCerrar: () => control?.detener(),
  });
  const estadoEl = m.el.querySelector('[data-estado]');
  const entregar = (codigo) => {
    if (!codigo) return;
    pitido(1040, 80);
    navigator.vibrate?.(40);
    const seguir = alLeer(codigo);
    if (!continuo && seguir !== false) m.cerrar();
  };
  iniciarEscaner(m.el.querySelector('video'), entregar)
    .then((c) => {
      control = c;
      if (!document.contains(m.el)) { c.detener(); return; }
      estadoEl.textContent = ayuda;
      if (c.tieneLinterna) {
        const b = m.el.querySelector('[data-linterna]');
        b.hidden = false; let encendida = false;
        b.addEventListener('click', () => { encendida = !encendida; c.linterna(encendida); });
      }
    })
    .catch((e) => { estadoEl.textContent = e.message; });
  m.el.querySelector('[data-manual]').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = e.target.codigo.value.trim();
    if (v) { e.target.codigo.value = ''; entregar(v); }
  });
  return m;
}

// ── PIN de empleado / autorización de gerente ───────────────────────────────

/**
 * Pide un PIN. Devuelve una promesa con el empleado identificado o null si se cancela.
 * empleado: si se indica, solo valida a esa persona; si no, busca entre todos (o solo gerentes).
 */
export function pedirPin({ titulo = 'Ingrese su PIN', subtitulo = '', empleado = null, soloGerente = false } = {}) {
  return new Promise((resolver) => {
    let pin = ''; let resultado = null; let ocupado = false;
    const m = abrirModal({
      titulo, ancho: 'ch',
      cuerpo: html`
        ${subtitulo ? html`<p class="texto-2 centro mb-2">${subtitulo}</p>` : ''}
        <div class="puntos-pin mb-3 mt-2" data-puntos>${[0, 1, 2, 3].map(() => html`<i></i>`)}</div>
        <div class="teclado" data-teclado>
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => html`<button type="button" data-t="${n}">${n}</button>`)}
          <button type="button" class="tecla-accion" data-t="borrar" aria-label="Borrar">${ico('delete', 22)}</button>
          <button type="button" data-t="0">0</button>
          <button type="button" class="tecla-accion" data-t="ok" aria-label="Aceptar">${ico('check', 22)}</button>
        </div>`,
      alCerrar: () => { document.removeEventListener('keydown', tecla, true); resolver(resultado); },
    });
    const puntos = m.el.querySelector('[data-puntos]');
    const pintar = () => {
      const n = Math.max(4, pin.length);
      puntos.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < pin.length ? 'lleno' : ''}"></i>`).join('');
    };
    const fallar = () => {
      puntos.classList.add('error'); navigator.vibrate?.(120);
      setTimeout(() => { puntos.classList.remove('error'); pin = ''; pintar(); }, 380);
    };
    const validar = async () => {
      if (ocupado || pin.length < 4) return;
      ocupado = true;
      const candidatos = empleado ? [empleado] : estado.empleados.filter((e) => e.activo && (!soloGerente || e.rol === 'gerente'));
      let hallado = null;
      for (const e of candidatos) { if (await verificarPin(e, pin)) { hallado = e; break; } }
      ocupado = false;
      if (hallado) { resultado = hallado; m.cerrar(); } else fallar();
    };
    const pulsar = (t) => {
      if (t === 'borrar') pin = pin.slice(0, -1);
      else if (t === 'ok') { validar(); return; }
      else if (pin.length < 6) pin += t;
      pintar();
    };
    m.el.querySelector('[data-teclado]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-t]'); if (b) pulsar(b.dataset.t);
    });
    const tecla = (e) => {
      if (/^\d$/.test(e.key)) { e.preventDefault(); pulsar(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); pulsar('borrar'); }
      else if (e.key === 'Enter') { e.preventDefault(); pulsar('ok'); }
    };
    document.addEventListener('keydown', tecla, true);
  });
}

// ── Formulario de producto ──────────────────────────────────────────────────

/**
 * Alta o edición de un producto.
 * opciones: { producto, plantilla (para duplicar), codigo (código recién escaneado), alGuardar(id) }
 */
export function abrirFormularioProducto({ producto = null, plantilla = null, codigo = '', alGuardar = null } = {}) {
  const base = producto || plantilla || {};
  const esNuevo = !producto;
  const cfg = estado.config;
  let fotoNueva = null; let fotoQuitada = false;
  const imp = cfg.impuesto_nombre || 'impuesto';

  const m = abrirModal({
    titulo: esNuevo ? 'Nuevo producto' : 'Editar producto', ancho: 'g',
    cuerpo: html`
      <form id="form-producto" autocomplete="off" novalidate>
        <div class="foto-editor mb-3">
          <div class="mini-foto" data-vista ${producto?.foto_v ? html`data-foto="${producto.id}" data-v="${producto.foto_v}"` : ''}>${iniciales(base.nombre || 'Nuevo')}</div>
          <div class="col" style="gap:8px">
            <div class="fila envuelve">
              <label class="btn btn-sec btn-ch">${ico('camera', 16)} Tomar foto
                <input type="file" accept="image/*" capture="environment" hidden data-foto-entrada></label>
              <label class="btn btn-sec btn-ch">${ico('image-plus', 16)} Elegir imagen
                <input type="file" accept="image/*" hidden data-foto-entrada></label>
              <button type="button" class="btn btn-fantasma btn-ch" data-quitar-foto ${producto?.foto_v ? '' : 'hidden'}>Quitar</button>
            </div>
            <span class="mini texto-3">La foto ayuda a encontrar el producto en la caja cuando no tiene código de barras.</span>
          </div>
        </div>

        <div class="form-rejilla">
          <div class="campo ancho"><label for="fp-nombre">Nombre del producto</label>
            <input class="entrada" id="fp-nombre" name="nombre" required maxlength="120" value="${base.nombre || ''}" placeholder="Ej. Bota vaquera Roper café"></div>
          <div class="campo"><label for="fp-detalle">Talla, color o modelo <span class="texto-3">(opcional)</span></label>
            <input class="entrada" id="fp-detalle" name="detalle" maxlength="80" value="${plantilla ? '' : base.detalle || ''}" placeholder="Ej. Talla 9"></div>
          <div class="campo"><label for="fp-categoria">Categoría</label>
            <select class="entrada" id="fp-categoria" name="categoria_id">
              <option value="">Sin categoría</option>
              ${estado.categorias.map((c) => html`<option value="${c.id}" ${base.categoria_id === c.id ? 'selected' : ''}>${c.nombre}</option>`)}
              <option value="__nueva">+ Nueva categoría…</option>
            </select></div>
        </div>

        <div class="form-seccion">Precio</div>
        <div class="form-rejilla">
          <div class="campo"><label for="fp-precio">Precio de venta</label>
            <div class="con-prefijo dinero"><span class="prefijo">$</span>
              <input class="entrada entrada-dinero" id="fp-precio" name="precio" inputmode="decimal" required value="${base.precio != null ? aCampo(base.precio) : ''}" placeholder="0.00"></div></div>
          <div class="campo"><label for="fp-costo">Costo <span class="texto-3">(lo que le cuesta a la tienda)</span></label>
            <div class="con-prefijo dinero"><span class="prefijo">$</span>
              <input class="entrada entrada-dinero" id="fp-costo" name="costo" inputmode="decimal" value="${base.costo ? aCampo(base.costo) : ''}" placeholder="0.00"></div></div>
          <label class="interruptor"><input type="checkbox" name="gravable" ${base.gravable !== false ? 'checked' : ''}><span class="pista"></span>
            <span class="texto"><strong>Cobra ${imp}</strong><span>Desactive si el artículo está exento</span></span></label>
          <label class="interruptor"><input type="checkbox" name="incluye_impuesto" ${(esNuevo && !plantilla ? cfg.precios_incluyen_impuesto : base.incluye_impuesto) ? 'checked' : ''}><span class="pista"></span>
            <span class="texto"><strong>El precio ya incluye ${imp}</strong><span>Si no, se suma al cobrar</span></span></label>
          <div class="resumen-precio ancho" data-resumen></div>
        </div>

        <div class="form-seccion">Identificación</div>
        <div class="form-rejilla">
          <div class="campo"><label for="fp-codigo">Código de barras <span class="texto-3">(opcional)</span></label>
            <div class="con-prefijo con-sufijo"><span class="prefijo">${ico('barcode', 16)}</span>
              <input class="entrada" id="fp-codigo" name="codigo" value="${codigo || (plantilla ? '' : base.codigo || '')}" placeholder="Sin código" inputmode="text" data-lector>
              <button type="button" class="btn-icono sufijo" data-escanear aria-label="Escanear con la cámara">${ico('scan-barcode', 20)}</button></div></div>
          <div class="campo"><label for="fp-sku">Clave interna (SKU)</label>
            <input class="entrada" id="fp-sku" name="sku" value="${producto ? producto.sku || '' : siguienteSku()}" maxlength="20">
            <span class="ayuda">Se usa en las etiquetas de productos sin código.</span></div>
        </div>

        <div class="form-seccion">Existencias</div>
        <div class="form-rejilla">
          <label class="interruptor ancho"><input type="checkbox" name="controla_stock" ${base.controla_stock !== false ? 'checked' : ''}><span class="pista"></span>
            <span class="texto"><strong>Controlar existencias</strong><span>Descuenta del inventario en cada venta</span></span></label>
          ${esNuevo
            ? html`<div class="campo" data-solo-stock><label for="fp-stock">Existencia inicial</label>
                <input class="entrada" id="fp-stock" name="stock" inputmode="numeric" value="" placeholder="0"></div>`
            : html`<div class="campo" data-solo-stock><label>Existencia actual</label>
                <div class="fila"><strong class="num" style="font-size:1.2rem">${producto.stock ?? 0}</strong>
                <button type="button" class="btn btn-sec btn-ch" data-ajustar>${ico('sliders-horizontal', 15)} Ajustar</button></div></div>`}
          <div class="campo" data-solo-stock><label for="fp-minimo">Avisar cuando queden</label>
            <input class="entrada" id="fp-minimo" name="stock_minimo" inputmode="numeric" value="${base.stock_minimo ?? cfg.stock_minimo_defecto ?? 0}"></div>
          <label class="interruptor ancho"><input type="checkbox" name="activo" ${base.activo !== false ? 'checked' : ''}><span class="pista"></span>
            <span class="texto"><strong>Disponible para la venta</strong><span>Aparece en la caja registradora</span></span></label>
        </div>
      </form>`,
    pie: html`
      ${esNuevo ? '' : html`<button type="button" class="btn btn-peligro-suave izq" data-eliminar>${ico('trash-2', 16)} Eliminar</button>`}
      <button type="button" class="btn btn-sec" data-otra title="Guarda y abre otro igual para capturar otra talla">${ico('copy', 16)} Guardar y crear otra talla</button>
      <button type="submit" form="form-producto" class="btn btn-pri" data-guardar>${ico('check', 16)} Guardar</button>`,
  });

  const form = m.el.querySelector('form');
  const vista = m.el.querySelector('[data-vista]');
  hidratarFotos(m.el);

  const pintarResumen = () => {
    const d = leerFormulario(form);
    const p = { precio: aCentavos(d.precio) || 0, gravable: d.gravable, incluye_impuesto: d.incluye_impuesto };
    const neto = precioNeto(p, tasaBp()); const final = precioFinal(p, tasaBp());
    const costo = aCentavos(d.costo) || 0;
    const mg = margen(neto, costo);
    m.el.querySelector('[data-resumen]').innerHTML = html`
      <div><span>Sin ${imp}</span><strong>${dinero(neto)}</strong></div>
      <div><span>El cliente paga</span><strong>${dinero(final)}</strong></div>
      <div><span>Ganancia</span><strong class="${mg != null && mg < 0 ? 'negativo' : ''}">${costo ? html`<b>${dinero(neto - costo)}</b> <i>${mg == null ? '—' : mg.toFixed(0) + '%'}</i>` : '—'}</strong></div>`.toString();
    form.incluye_impuesto.closest('.interruptor').style.opacity = d.gravable ? 1 : 0.45;
    m.el.querySelectorAll('[data-solo-stock]').forEach((el) => { el.style.display = d.controla_stock ? '' : 'none'; });
  };
  form.addEventListener('input', pintarResumen);
  pintarResumen();

  form.nombre.addEventListener('input', () => { if (!vista.classList.contains('con-foto')) vista.textContent = iniciales(form.nombre.value || 'Nuevo'); });

  form.categoria_id.addEventListener('change', async () => {
    if (form.categoria_id.value !== '__nueva') return;
    const nombre = await pedirTexto({ titulo: 'Nueva categoría', etiqueta: 'Nombre de la categoría', textoSi: 'Crear', marcador: 'Ej. Chamarras' });
    form.categoria_id.value = base.categoria_id || '';
    if (!nombre) return;
    try {
      await guardarCategoria(null, { nombre });
      const c = estado.categorias.find((x) => x.nombre === nombre);
      if (c) { form.categoria_id.insertBefore(new Option(c.nombre, c.id), form.categoria_id.lastElementChild); form.categoria_id.value = c.id; }
    } catch (e) { avisarError(e); }
  });

  m.el.querySelectorAll('[data-foto-entrada]').forEach((entrada) => entrada.addEventListener('change', async () => {
    const archivo = entrada.files?.[0]; entrada.value = '';
    if (!archivo) return;
    try {
      fotoNueva = await reducirImagen(archivo); fotoQuitada = false;
      vista.style.backgroundImage = `url(${fotoNueva})`; vista.classList.add('con-foto');
      m.el.querySelector('[data-quitar-foto]').hidden = false;
    } catch (e) { avisarError(e); }
  }));
  m.el.querySelector('[data-quitar-foto]').addEventListener('click', (e) => {
    fotoNueva = null; fotoQuitada = true;
    vista.style.backgroundImage = ''; vista.classList.remove('con-foto'); vista.textContent = iniciales(form.nombre.value || 'Nuevo');
    e.currentTarget.hidden = true;
  });

  m.el.querySelector('[data-escanear]').addEventListener('click', () => abrirEscaner({
    titulo: 'Escanear código del producto',
    alLeer: (c) => {
      const otro = buscarPorCodigo(c);
      if (otro && otro.id !== producto?.id) { aviso(`Ese código ya lo usa "${otro.nombre}".`, 'alerta'); return false; }
      form.codigo.value = c; return true;
    },
  }));
  m.el.querySelector('[data-ajustar]')?.addEventListener('click', () => { m.cerrar(); abrirAjusteStock(producto); });

  const guardar = async (boton, crearOtra) => {
    const d = leerFormulario(form);
    const precio = aCentavos(d.precio);
    if (!d.nombre.trim()) { aviso('Escriba el nombre del producto.', 'alerta'); form.nombre.focus(); return; }
    if (precio == null || precio < 0) { aviso('Escriba un precio válido.', 'alerta'); form.precio.focus(); return; }
    if (d.categoria_id === '__nueva') d.categoria_id = '';
    const datos = { ...d, precio, costo: aCentavos(d.costo) || 0, stock: Number(d.stock) || 0, stock_minimo: Number(d.stock_minimo) || 0 };
    await conCarga(boton, async () => {
      const id = await guardarProducto(producto?.id || null, datos);
      if (fotoNueva) await guardarFoto(id, fotoNueva).catch(avisarError);
      else if (fotoQuitada && producto?.foto_v) await quitarFoto(id).catch(avisarError);
      aviso(esNuevo ? 'Producto registrado' : 'Cambios guardados');
      m.cerrar();
      alGuardar?.(id);
      if (crearOtra) abrirFormularioProducto({ plantilla: { ...datos, foto_v: 0 }, alGuardar });
    });
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); guardar(m.el.querySelector('[data-guardar]'), false); });
  m.el.querySelector('[data-otra]').addEventListener('click', (e) => guardar(e.currentTarget, true));
  m.el.querySelector('[data-eliminar]')?.addEventListener('click', async (e) => {
    const boton = e.currentTarget;
    const si = await confirmar({
      titulo: '¿Eliminar producto?', peligro: true, textoSi: 'Eliminar',
      mensaje: `"${producto.nombre}${producto.detalle ? ' · ' + producto.detalle : ''}" dejará de aparecer en el catálogo y en la caja. Las ventas anteriores se conservan.`,
    });
    if (!si) return;
    await conCarga(boton, async () => { await eliminarProducto(producto.id); aviso('Producto eliminado'); m.cerrar(); alGuardar?.(null); });
  });
  return m;
}

// ── Ajuste de existencias ───────────────────────────────────────────────────

export function abrirAjusteStock(producto, { alGuardar = null } = {}) {
  let tipo = 'entrada';
  const m = abrirModal({
    titulo: 'Ajustar existencias', ancho: 'ch',
    cuerpo: html`
      <div class="fila mb-3">
        ${fotoProducto(producto, 48)}
        <div class="crece"><div class="fuerte corta">${producto.nombre}</div>
          <div class="chico texto-3">${producto.detalle || nombreCategoria(producto.categoria_id)} · Hay <strong class="num">${producto.stock ?? 0}</strong></div></div>
      </div>
      <form id="form-stock" class="col" style="gap:14px" autocomplete="off">
        <div class="segmento segmento-bloque" data-tipo>
          <button type="button" data-v="entrada" class="activo">${ico('package-plus', 16)} Entrada</button>
          <button type="button" data-v="salida">${ico('package-minus', 16)} Salida</button>
          <button type="button" data-v="conteo">${ico('clipboard-list', 16)} Conteo</button>
        </div>
        <div class="campo"><label for="fs-cantidad" data-etq>Unidades que entran</label>
          <input class="entrada entrada-g centro num" id="fs-cantidad" name="cantidad" inputmode="numeric" pattern="[0-9]*" required autofocus placeholder="0"></div>
        <div class="campo" data-costo><label for="fs-costo">Costo por unidad <span class="texto-3">(opcional, actualiza el costo)</span></label>
          <div class="con-prefijo dinero"><span class="prefijo">$</span>
            <input class="entrada entrada-dinero" id="fs-costo" name="costo" inputmode="decimal" placeholder="${aCampo(producto.costo || 0)}"></div></div>
        <div class="campo"><label for="fs-nota">Nota <span class="texto-3">(opcional)</span></label>
          <input class="entrada" id="fs-nota" name="nota" maxlength="200" placeholder="Ej. Pedido del proveedor"></div>
        <div class="nota-form" data-vista-previa hidden></div>
      </form>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button>
              <button type="submit" form="form-stock" class="btn btn-pri" data-guardar>Guardar movimiento</button>`,
  });
  const form = m.el.querySelector('form');
  const etiquetas = { entrada: 'Unidades que entran', salida: 'Unidades que salen (merma, uso interno…)', conteo: 'Unidades contadas en la tienda' };
  const pintar = () => {
    m.el.querySelectorAll('[data-tipo] button').forEach((b) => b.classList.toggle('activo', b.dataset.v === tipo));
    m.el.querySelector('[data-etq]').textContent = etiquetas[tipo];
    m.el.querySelector('[data-costo]').hidden = tipo !== 'entrada' || !esGerente();
    const n = Number(form.cantidad.value);
    const previa = m.el.querySelector('[data-vista-previa]');
    if (form.cantidad.value === '' || !Number.isFinite(n) || n < 0) { previa.hidden = true; return; }
    const actual = producto.stock || 0;
    const nuevo = tipo === 'entrada' ? actual + n : tipo === 'salida' ? actual - n : n;
    previa.hidden = false;
    previa.innerHTML = html`${ico('info', 16)}<span>La existencia quedará en <strong>${nuevo}</strong> (${nuevo - actual >= 0 ? '+' : ''}${nuevo - actual}).</span>`.toString();
  };
  m.el.querySelector('[data-tipo]').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { tipo = b.dataset.v; pintar(); form.cantidad.focus(); } });
  form.addEventListener('input', pintar);
  pintar();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = leerFormulario(form);
    conCarga(m.el.querySelector('[data-guardar]'), async () => {
      await ajustarStock(producto.id, { tipo, cantidad: d.cantidad, nota: d.nota, costo: d.costo ? aCentavos(d.costo) : null });
      aviso('Existencias actualizadas'); m.cerrar(); alGuardar?.();
    });
  });
  return m;
}

// ── Detalle de venta y devoluciones ─────────────────────────────────────────

export function insigniaVenta(v) {
  if (v.tipo === 'devolucion') return insignia('Devolución', 'peligro', 'undo-2');
  if (v.estado === 'devuelta') return insignia('Devuelta', 'peligro');
  if (v.estado === 'devuelta_parcial') return insignia('Devolución parcial', 'alerta');
  return insignia('Completada', 'ok');
}

export const textoPagos = (v) => [...new Set((v.pagos || []).map((p) => METODOS[p.metodo] || p.metodo))].join(' + ') || '—';

/**
 * Muestra una venta. opciones:
 *  - devolucion: true permite devolver · contexto: { turno, caja } de donde sale el efectivo (caja)
 *  - autorizar: true pide PIN de gerente antes de devolver (para cajeros)
 */
export async function abrirDetalleVenta(ventaOId, opciones = {}) {
  const { devolucion = true, contexto = null, autorizar = false, alCambiar = null } = opciones;
  let v = typeof ventaOId === 'string' ? await obtenerVenta(ventaOId).catch(() => null) : ventaOId;
  if (!v) { aviso('No se encontró la venta.', 'error'); return null; }
  const esDev = v.tipo === 'devolucion';
  const disp = esDev ? [] : disponibleParaDevolver(v);
  const puedeDevolver = devolucion && !esDev && disp.some((n) => n > 0);
  const m = abrirModal({
    titulo: `${esDev ? 'Devolución' : 'Venta'} ${v.folio}`, ancho: 'm',
    cuerpo: html`
      <div class="fila envuelve mb-2">${insigniaVenta(v)}
        ${esDev && v.venta_origen_id ? html`<button type="button" class="enlace chico" data-origen>Ver venta ${v.venta_origen_folio}</button>` : ''}</div>
      <div class="datos-pares mb-3">
        <div><span>Fecha</span><strong>${fechaHora(v.fecha, zona())}</strong></div>
        <div><span>Caja</span><strong>${v.caja_nombre || '—'}</strong></div>
        <div><span>Atendió</span><strong>${v.empleado_nombre || '—'}</strong></div>
        <div><span>Pago</span><strong>${textoPagos(v)}</strong></div>
      </div>
      <div class="renglones">
        ${v.items.map((it, i) => html`
          <div class="renglon">
            <span class="cant num">${it.cantidad}</span>
            <div class="crece">
              <div class="fuerte">${it.nombre}</div>
              <div class="chico texto-3">${[it.detalle, `${dinero(it.precio)} c/u`, it.descuento ? `desc. ${dinero(Math.abs(it.descuento))}` : '', it.gravable === false ? 'exento' : ''].filter(Boolean).join(' · ')}</div>
              ${!esDev && v.devuelto?.[i] ? html`<div class="mini negativo fuerte">Devuelto: ${v.devuelto[i]}</div>` : ''}
            </div>
            <strong class="num">${dinero(it.total)}</strong>
          </div>`)}
      </div>
      <div class="totales">
        <div><span>Subtotal</span><span class="num">${dinero(v.subtotal)}</span></div>
        ${v.descuento ? html`<div><span>Descuentos aplicados</span><span class="num">${dinero(v.descuento)}</span></div>` : ''}
        <div><span>${v.impuesto_nombre || estado.config.impuesto_nombre}</span><span class="num">${dinero(v.impuesto)}</span></div>
        ${v.redondeo ? html`<div><span>Redondeo de efectivo</span><span class="num">${dinero(v.redondeo)}</span></div>` : ''}
        <div class="gran-total"><span>${esDev ? 'Reembolso' : 'Total'}</span><span class="num">${dinero(v.total_cobrado ?? v.total)}</span></div>
        ${v.cambio ? html`<div><span>Recibido / cambio</span><span class="num">${dinero((v.total_cobrado ?? v.total) + v.cambio)} / ${dinero(v.cambio)}</span></div>` : ''}
        ${v.total_devuelto ? html`<div class="negativo"><span>Total devuelto</span><span class="num">${dinero(v.total_devuelto)}</span></div>` : ''}
      </div>
      ${esDev && (v.motivo || v.autorizo) ? html`<p class="chico texto-2 mt-2">${v.motivo ? `Motivo: ${v.motivo}. ` : ''}${v.autorizo ? `Autorizó: ${v.autorizo.nombre}.` : ''}${v.reingreso === false ? ' La mercancía no regresó al inventario.' : ''}</p>` : ''}
      ${v.nota ? html`<p class="chico texto-2 mt-2">Nota: ${v.nota}</p>` : ''}`,
    pie: html`
      ${puedeDevolver ? html`<button type="button" class="btn btn-peligro-suave izq" data-devolver>${ico('undo-2', 16)} Devolución</button>` : ''}
      <button type="button" class="btn btn-sec" data-imprimir>${ico('printer', 16)} Imprimir recibo</button>
      <button type="button" class="btn btn-pri" data-cerrar>Cerrar</button>`,
  });
  m.el.querySelector('[data-imprimir]').addEventListener('click', () => imprimirRecibo(v));
  m.el.querySelector('[data-origen]')?.addEventListener('click', () => { m.cerrar(); abrirDetalleVenta(v.venta_origen_id, opciones); });
  m.el.querySelector('[data-devolver]')?.addEventListener('click', async () => {
    let autorizo = null;
    if (autorizar) {
      autorizo = await pedirPin({ titulo: 'Autorización de gerente', subtitulo: 'Las devoluciones requieren el PIN de un gerente.', soloGerente: true });
      if (!autorizo) return;
    }
    m.cerrar();
    abrirDevolucion(v, { contexto, autorizo, alCambiar });
  });
  return m;
}

export function abrirDevolucion(v, { contexto = null, autorizo = null, alCambiar = null } = {}) {
  const disp = disponibleParaDevolver(v);
  const cant = disp.map(() => 0);
  const metodoOriginal = (v.pagos || []).slice().sort((a, b) => b.monto - a.monto)[0]?.metodo || 'efectivo';
  let metodo = metodoOriginal;
  const cajasAbiertas = contexto ? [] : estado.cajas.filter((c) => c.turno_id);

  const m = abrirModal({
    titulo: `Devolución de ${v.folio}`, ancho: 'm',
    cuerpo: html`
      <div class="fila-entre mb-2"><span class="etiqueta">Artículos a devolver</span>
        <button type="button" class="enlace chico" data-todo>Devolver todo</button></div>
      <div class="renglones" data-renglones>
        ${v.items.map((it, i) => html`
          <div class="renglon" style="align-items:center">
            <div class="crece"><div class="fuerte">${it.nombre}</div>
              <div class="chico texto-3">${[it.detalle, `${dinero(Math.round(it.total / it.cantidad))} c/u`, disp[i] ? `disponibles: ${disp[i]}` : 'ya devuelto'].filter(Boolean).join(' · ')}</div></div>
            <div class="paso-cant" ${disp[i] ? '' : 'style="opacity:.4;pointer-events:none"'}>
              <button type="button" data-menos="${i}" aria-label="Menos">${ico('minus', 16)}</button>
              <output data-cant="${i}">0</output>
              <button type="button" data-mas="${i}" aria-label="Más">${ico('plus', 16)}</button>
            </div>
          </div>`)}
      </div>
      <div class="form-seccion">Reembolso</div>
      <div class="col" style="gap:14px">
        <div class="segmento segmento-bloque" data-metodo>
          ${['efectivo', 'debito', 'credito'].map((k) => html`<button type="button" data-v="${k}" class="${k === metodo ? 'activo' : ''}">${METODOS[k]}</button>`)}
        </div>
        ${cajasAbiertas.length ? html`
          <div class="campo" data-caja-origen><label for="dv-caja">¿De qué caja sale el efectivo?</label>
            <select class="entrada" id="dv-caja">
              <option value="">Ninguna (fuera de caja)</option>
              ${cajasAbiertas.map((c) => html`<option value="${c.id}">${c.nombre}</option>`)}
            </select></div>` : ''}
        <label class="interruptor"><input type="checkbox" data-reingresar checked><span class="pista"></span>
          <span class="texto"><strong>Regresar al inventario</strong><span>Desactive si la mercancía está dañada</span></span></label>
        <div class="campo"><label for="dv-motivo">Motivo</label>
          <input class="entrada" id="dv-motivo" maxlength="200" placeholder="Ej. Cambio de talla"></div>
      </div>
      <div class="totales"><div class="gran-total"><span>A reembolsar</span><span class="num" data-total>${dinero(0)}</span></div></div>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button>
              <button type="button" class="btn btn-peligro" data-confirmar disabled>${ico('undo-2', 16)} Registrar devolución</button>`,
  });
  const totalActual = () => {
    let t = 0;
    v.items.forEach((it, i) => { if (cant[i]) t += Math.round((it.total * cant[i]) / it.cantidad); });
    return metodo === 'efectivo' && estado.config.redondeo_efectivo !== false ? redondearEfectivo(t) : t;
  };
  const pintar = () => {
    cant.forEach((n, i) => { m.el.querySelector(`[data-cant="${i}"]`).textContent = n; });
    m.el.querySelectorAll('[data-metodo] button').forEach((b) => b.classList.toggle('activo', b.dataset.v === metodo));
    m.el.querySelector('[data-total]').textContent = dinero(totalActual());
    m.el.querySelector('[data-confirmar]').disabled = !cant.some((n) => n > 0);
    const co = m.el.querySelector('[data-caja-origen]'); if (co) co.hidden = metodo !== 'efectivo';
  };
  m.el.addEventListener('click', (e) => {
    const mas = e.target.closest('[data-mas]'); const menos = e.target.closest('[data-menos]'); const met = e.target.closest('[data-metodo] button');
    if (mas) { const i = Number(mas.dataset.mas); cant[i] = Math.min(disp[i], cant[i] + 1); }
    else if (menos) { const i = Number(menos.dataset.menos); cant[i] = Math.max(0, cant[i] - 1); }
    else if (met) metodo = met.dataset.v;
    else if (e.target.closest('[data-todo]')) disp.forEach((n, i) => { cant[i] = n; });
    else return;
    pintar();
  });
  m.el.querySelector('[data-confirmar]').addEventListener('click', (e) => conCarga(e.currentTarget, async () => {
    let ctx = contexto;
    const sel = m.el.querySelector('#dv-caja');
    if (!ctx && sel?.value && metodo === 'efectivo') {
      const caja = estado.cajas.find((c) => c.id === sel.value);
      if (caja?.turno_id) ctx = { caja, turno: { id: caja.turno_id } };
    }
    const { devolucion, sincronizada } = devolverVenta(v, {
      renglones: cant.map((cantidad, indice) => ({ indice, cantidad })), metodo,
      reingresar: m.el.querySelector('[data-reingresar]').checked, motivo: m.el.querySelector('#dv-motivo').value,
      turno: ctx?.turno || null, caja: ctx?.caja || null, autorizo,
    });
    sincronizada.catch((err) => { console.error(err); aviso('La devolución no se pudo sincronizar. Revise la conexión.', 'error'); });
    aviso(`Devolución ${devolucion.folio} registrada: ${dinero(Math.abs(devolucion.total_cobrado))}`);
    m.cerrar();
    alCambiar?.(devolucion);
    if (await confirmar({ titulo: 'Devolución registrada', mensaje: `Reembolse ${dinero(Math.abs(devolucion.total_cobrado))} en ${METODOS[metodo].toLowerCase()}. ¿Imprimir comprobante?`, textoSi: 'Imprimir', textoNo: 'No, gracias' })) {
      imprimirRecibo(devolucion);
    }
  }));
  pintar();
  return m;
}

/** Elemento "sin conexión / sincronizando" que se actualiza solo. */
export function indicadorConexion() {
  const el = crear(html`<span class="sin-conexion" hidden></span>`);
  const pintar = () => {
    const fuera = !navigator.onLine;
    el.hidden = !fuera;
    el.innerHTML = html`${ico('wifi-off', 14)} Sin conexión${estado.pendientes ? ` · ${estado.pendientes} por enviar` : ''}`.toString();
  };
  window.addEventListener('online', pintar); window.addEventListener('offline', pintar);
  import('./datos.js').then(({ alCambiar }) => alCambiar('pendientes', pintar));
  pintar();
  return el;
}
