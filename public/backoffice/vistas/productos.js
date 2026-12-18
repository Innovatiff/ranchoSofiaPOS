// Productos: catálogo con precios, costos, impuestos y existencias.
import {
  html, ico, montar, vacio, abrirModal, confirmar, aviso, avisarError, conCarga, descargar, debounce, pedirTexto, hayModal,
} from '../../compartido/ui.js';
import {
  estado, alCambiar, tasaBp, nombreCategoria, guardarProducto, guardarCategoria, eliminarCategoria, eliminarProducto, importarProductos,
} from '../../compartido/datos.js';
import { dinero, coincide, estadoStock, precioNeto, precioFinal, margen, aCsv, aCampo, leerCsv, aCentavos, normalizar } from '../../compartido/calculos.js';
import { fotoProducto, hidratarFotos, insigniaStock, abrirFormularioProducto, abrirAjusteStock } from '../../compartido/componentes.js';
import { imprimir, htmlEtiquetas } from '../../compartido/recibo.js';
import { escucharLector } from '../../compartido/escaner.js';

export function vista(el) {
  const f = { q: '', categoria: '', estado: 'todos' };
  const seleccion = new Set();

  montar(el, html`
    <div class="herramientas">
      <div class="buscador"><span>${ico('search', 17)}</span><input class="entrada" type="search" placeholder="Buscar por nombre, talla, SKU o código de barras" data-q data-lector></div>
      <select class="entrada" data-cat aria-label="Categoría"></select>
      <select class="entrada" data-estado aria-label="Estado">
        <option value="todos">Todos</option><option value="activos">Activos</option><option value="inactivos">Inactivos</option>
        <option value="bajo">Stock bajo</option><option value="agotado">Agotados</option><option value="sin_codigo">Sin código de barras</option>
      </select>
      <div class="fila separa envuelve">
        <button type="button" class="btn btn-sec" data-categorias>${ico('tags', 16)} Categorías</button>
        <button type="button" class="btn btn-sec" data-importar>${ico('upload', 16)} Importar</button>
        <button type="button" class="btn btn-sec" data-exportar>${ico('download', 16)} Exportar</button>
        <button type="button" class="btn btn-pri" data-nuevo>${ico('plus', 17)} Nuevo producto</button>
      </div>
    </div>
    <div data-seleccion></div>
    <section class="tarjeta" data-tabla></section>`);

  const filtrados = () => estado.productos.filter((p) => {
    if (f.categoria && (f.categoria === '__sin' ? p.categoria_id : p.categoria_id !== f.categoria)) return false;
    if (f.estado === 'activos' && !p.activo) return false;
    if (f.estado === 'inactivos' && p.activo) return false;
    if (['bajo', 'agotado'].includes(f.estado) && estadoStock(p) !== f.estado) return false;
    if (f.estado === 'sin_codigo' && p.codigo) return false;
    return coincide(p, f.q, nombreCategoria(p.categoria_id));
  });

  const pintarCategorias = () => {
    const sel = el.querySelector('[data-cat]');
    montar(sel, html`<option value="">Todas las categorías</option>
      ${estado.categorias.map((c) => html`<option value="${c.id}">${c.nombre}</option>`)}<option value="__sin">Sin categoría</option>`);
    sel.value = f.categoria;
    if (sel.value !== f.categoria) { f.categoria = ''; sel.value = ''; }
  };

  const pintarSeleccion = () => {
    for (const id of [...seleccion]) if (!estado.productos.some((p) => p.id === id)) seleccion.delete(id);
    const cont = el.querySelector('[data-seleccion]');
    if (!seleccion.size) { cont.innerHTML = ''; return; }
    montar(cont, html`<div class="barra-seleccion">
      <strong>${seleccion.size} seleccionado${seleccion.size === 1 ? '' : 's'}</strong>
      <button type="button" class="btn btn-fantasma btn-ch" data-etiquetas>${ico('printer', 15)} Imprimir etiquetas</button>
      <button type="button" class="btn btn-fantasma btn-ch" data-activar>${ico('eye', 15)} Activar / desactivar</button>
      <button type="button" class="btn btn-fantasma btn-ch" data-borrar>${ico('trash-2', 15)} Eliminar</button>
      <button type="button" class="btn btn-fantasma btn-ch separa" data-limpiar>Quitar selección</button>
    </div>`);
  };

  const pintar = () => {
    const cont = el.querySelector('[data-tabla]');
    const lista = filtrados();
    if (!estado.productos.length) {
      montar(cont, vacio({ icono: 'tags', titulo: 'Aún no hay productos', texto: 'Registre su primer producto o importe su lista desde un archivo CSV.',
        accion: html`<button type="button" class="btn btn-pri" data-nuevo>${ico('plus', 17)} Nuevo producto</button>` }));
      return;
    }
    if (!lista.length) { montar(cont, vacio({ icono: 'search', titulo: 'Sin resultados', texto: 'Ningún producto coincide con la búsqueda o los filtros.' })); return; }
    const tasa = tasaBp(); const imp = estado.config.impuesto_nombre;
    const todos = lista.every((p) => seleccion.has(p.id));
    montar(cont, html`<div class="tabla-caja"><table class="tabla">
      <thead><tr>
        <th style="width:1%"><input type="checkbox" class="casilla" data-todos ${todos ? 'checked' : ''} aria-label="Seleccionar todos"></th>
        <th style="width:30%">Producto</th><th>Categoría</th><th>SKU / código</th><th class="der">Costo</th><th class="der">Precio</th><th class="der">Con ${imp}</th><th class="der">Margen</th><th>Existencia</th><th></th>
      </tr></thead>
      <tbody>${lista.slice(0, 600).map((p) => {
        const neto = precioNeto(p, tasa); const mg = p.costo ? margen(neto, p.costo) : null;
        return html`<tr class="clic ${p.activo ? '' : 'fila-inactiva'}" data-id="${p.id}">
          <td><input type="checkbox" class="casilla" data-sel="${p.id}" ${seleccion.has(p.id) ? 'checked' : ''} aria-label="Seleccionar"></td>
          <td><div class="celda-producto">${fotoProducto(p, 40)}<div><div class="nombre">${p.nombre}</div><div class="sub">${[p.detalle, p.activo ? '' : 'Inactivo'].filter(Boolean).join(' · ') || ' '}</div></div></div></td>
          <td class="texto-2">${nombreCategoria(p.categoria_id)}</td>
          <td class="chico"><div class="num">${p.sku}</div>${p.codigo ? html`<div class="texto-3 num">${ico('barcode', 12)} ${p.codigo}</div>` : ''}</td>
          <td class="der num texto-2">${p.costo ? dinero(p.costo) : '—'}</td>
          <td class="der num fuerte">${dinero(p.precio)}${p.gravable === false ? html`<div class="mini texto-3">exento</div>` : p.incluye_impuesto ? html`<div class="mini texto-3">${imp} incl.</div>` : ''}</td>
          <td class="der num">${dinero(precioFinal(p, tasa))}</td>
          <td class="der num ${mg != null && mg < 0 ? 'negativo' : ''}">${mg == null ? '—' : `${mg.toFixed(0)}%`}</td>
          <td>${insigniaStock(p)}</td>
          <td class="acciones">
            <button type="button" class="btn-icono" data-ajustar="${p.id}" title="Ajustar existencias" aria-label="Ajustar existencias">${ico('sliders-horizontal', 17)}</button>
            <button type="button" class="btn-icono" data-duplicar="${p.id}" title="Duplicar (otra talla)" aria-label="Duplicar">${ico('copy', 17)}</button>
          </td>
        </tr>`;
      })}</tbody>
      <tfoot><tr><td colspan="10">${lista.length} producto${lista.length === 1 ? '' : 's'}${lista.length > 600 ? ' (se muestran los primeros 600; use la búsqueda)' : ''}</td></tr></tfoot>
    </table></div>`);
    hidratarFotos(cont);
  };
  const repintar = () => { pintarSeleccion(); pintar(); };
  const porId = (id) => estado.productos.find((p) => p.id === id);

  el.querySelector('[data-q]').addEventListener('input', debounce((e) => { f.q = e.target.value; pintar(); }, 120));
  el.querySelector('[data-cat]').addEventListener('change', (e) => { f.categoria = e.target.value; pintar(); });
  el.querySelector('[data-estado]').addEventListener('change', (e) => { f.estado = e.target.value; pintar(); });

  el.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-nuevo]')) { abrirFormularioProducto(); return; }
    if (t.closest('[data-categorias]')) { abrirCategorias(); return; }
    if (t.closest('[data-importar]')) { abrirImportar(); return; }
    if (t.closest('[data-exportar]')) { exportar(filtrados()); return; }
    if (t.closest('[data-limpiar]')) { seleccion.clear(); repintar(); return; }
    if (t.closest('[data-etiquetas]')) { abrirEtiquetas([...seleccion].map(porId).filter(Boolean)); return; }
    if (t.closest('[data-activar]')) {
      const lista = [...seleccion].map(porId).filter(Boolean);
      const activar = lista.some((p) => !p.activo);
      await conCarga(t.closest('button'), async () => {
        for (const p of lista) await guardarProducto(p.id, { ...p, activo: activar });
        aviso(`${lista.length} producto${lista.length === 1 ? '' : 's'} ${activar ? 'activado' : 'desactivado'}${lista.length === 1 ? '' : 's'}`);
      });
      return;
    }
    if (t.closest('[data-borrar]')) {
      const lista = [...seleccion].map(porId).filter(Boolean);
      if (!(await confirmar({ titulo: `¿Eliminar ${lista.length} producto${lista.length === 1 ? '' : 's'}?`, mensaje: 'Dejarán de aparecer en el catálogo y en la caja. Las ventas anteriores se conservan.', textoSi: 'Eliminar', peligro: true }))) return;
      try { for (const p of lista) await eliminarProducto(p.id); seleccion.clear(); aviso('Productos eliminados'); } catch (err) { avisarError(err); }
      return;
    }
    const sel = t.closest('[data-sel]');
    if (sel) { if (sel.checked) seleccion.add(sel.dataset.sel); else seleccion.delete(sel.dataset.sel); pintarSeleccion(); return; }
    if (t.closest('[data-todos]')) {
      const marcar = t.closest('[data-todos]').checked;
      filtrados().forEach((p) => { if (marcar) seleccion.add(p.id); else seleccion.delete(p.id); });
      repintar(); return;
    }
    const aj = t.closest('[data-ajustar]'); if (aj) { abrirAjusteStock(porId(aj.dataset.ajustar)); return; }
    const du = t.closest('[data-duplicar]'); if (du) { abrirFormularioProducto({ plantilla: porId(du.dataset.duplicar) }); return; }
    const fila = t.closest('tr[data-id]');
    if (fila && !t.closest('td:first-child')) { const p = porId(fila.dataset.id); if (p) abrirFormularioProducto({ producto: p }); }
  });

  // Un lector USB de códigos escribe en el buscador y filtra al instante.
  const bajaLector = escucharLector((codigo) => {
    if (hayModal()) return;
    const q = el.querySelector('[data-q]'); q.value = codigo; f.q = codigo; pintar();
  });
  const bajas = [alCambiar('productos', repintar), alCambiar('categorias', () => { pintarCategorias(); pintar(); }), alCambiar('config', pintar), bajaLector];
  pintarCategorias(); repintar();
  return () => bajas.forEach((b) => b());
}

// ── Categorías ──────────────────────────────────────────────────────────────

function abrirCategorias() {
  const m = abrirModal({
    titulo: 'Categorías', ancho: 'ch',
    cuerpo: html`<div data-lista></div>
      <button type="button" class="btn btn-sec btn-bloque mt-2" data-nueva>${ico('plus', 16)} Nueva categoría</button>`,
    pie: html`<button type="button" class="btn btn-pri" data-cerrar>Listo</button>`,
    alCerrar: () => baja(),
  });
  const pintar = () => montar(m.el.querySelector('[data-lista]'), estado.categorias.length ? estado.categorias.map((c) => {
    const n = estado.productos.filter((p) => p.categoria_id === c.id).length;
    return html`<div class="cat-fila">
      <input type="color" value="${c.color || '#8b5a33'}" data-color="${c.id}" aria-label="Color">
      <div class="crece"><div class="fuerte">${c.nombre}</div><div class="mini texto-3">${n} producto${n === 1 ? '' : 's'}</div></div>
      <button type="button" class="btn-icono" data-renombrar="${c.id}" aria-label="Renombrar">${ico('pencil', 16)}</button>
      <button type="button" class="btn-icono" data-quitar="${c.id}" aria-label="Eliminar">${ico('trash-2', 16)}</button>
    </div>`;
  }) : html`<p class="texto-3 chico">Aún no hay categorías.</p>`);
  const baja = alCambiar('categorias', pintar);
  pintar();
  m.el.addEventListener('change', (e) => {
    const c = e.target.closest('[data-color]');
    const cat = c && estado.categorias.find((x) => x.id === c.dataset.color);
    if (cat) guardarCategoria(cat.id, { nombre: cat.nombre, color: c.value }).catch(avisarError);
  });
  m.el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-nueva]')) {
      const nombre = await pedirTexto({ titulo: 'Nueva categoría', etiqueta: 'Nombre', textoSi: 'Crear', marcador: 'Ej. Chamarras' });
      if (nombre) guardarCategoria(null, { nombre }).catch(avisarError);
      return;
    }
    const r = e.target.closest('[data-renombrar]'); const q = e.target.closest('[data-quitar]');
    const cat = estado.categorias.find((x) => x.id === (r?.dataset.renombrar || q?.dataset.quitar));
    if (!cat) return;
    if (r) {
      const nombre = await pedirTexto({ titulo: 'Renombrar categoría', etiqueta: 'Nombre', valor: cat.nombre });
      if (nombre) guardarCategoria(cat.id, { nombre, color: cat.color }).catch(avisarError);
    } else if (await confirmar({ titulo: `¿Eliminar "${cat.nombre}"?`, mensaje: 'Sus productos no se borran: quedan sin categoría.', textoSi: 'Eliminar', peligro: true })) {
      eliminarCategoria(cat.id).catch(avisarError);
    }
  });
}

// ── Etiquetas ───────────────────────────────────────────────────────────────

function abrirEtiquetas(productos) {
  const m = abrirModal({
    titulo: 'Imprimir etiquetas', ancho: 'ch',
    cuerpo: html`
      <p class="texto-2 chico mb-2">Cada etiqueta lleva nombre, precio y un código de barras con la clave interna (SKU), para poder escanear productos que no traen código de fábrica.</p>
      <div class="campo"><label for="et-copias">Copias de cada producto (${productos.length} seleccionado${productos.length === 1 ? '' : 's'})</label>
        <input class="entrada" id="et-copias" type="number" min="1" max="50" value="1"></div>
      <label class="interruptor mt-2"><input type="checkbox" id="et-final" checked><span class="pista"></span>
        <span class="texto"><strong>Mostrar precio con ${estado.config.impuesto_nombre}</strong><span>Lo que paga el cliente</span></span></label>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button><button type="button" class="btn btn-pri" data-ok>${ico('printer', 16)} Imprimir</button>`,
  });
  m.el.querySelector('[data-ok]').addEventListener('click', () => {
    const copias = Math.min(50, Math.max(1, Number(m.el.querySelector('#et-copias').value) || 1));
    const conImp = m.el.querySelector('#et-final').checked;
    imprimir(htmlEtiquetas(productos, { copias, precioDe: (p) => (conImp ? precioFinal(p, tasaBp()) : p.precio) }));
    m.cerrar();
  });
}

// ── Exportar / importar ─────────────────────────────────────────────────────

const ENCABEZADOS = ['nombre', 'detalle', 'categoria', 'precio', 'costo', 'existencia', 'codigo_barras', 'precio_incluye_impuesto'];

function exportar(lista) {
  descargar('productos_rancho_sofia.csv', aCsv(
    [...ENCABEZADOS, 'sku', 'activo'],
    lista.map((p) => [p.nombre, p.detalle || '', nombreCategoria(p.categoria_id), aCampo(p.precio), aCampo(p.costo || 0), p.controla_stock ? p.stock || 0 : '', p.codigo || '', p.incluye_impuesto ? 'si' : 'no', p.sku, p.activo ? 'si' : 'no'])));
}

function abrirImportar() {
  let filas = [];
  let incluyeDefecto = !!estado.config.precios_incluyen_impuesto;
  const m = abrirModal({
    titulo: 'Importar productos', ancho: 'g',
    cuerpo: html`
      <p class="texto-2 chico">Suba un archivo <strong>CSV</strong> (lo puede guardar desde Excel) con estas columnas. Solo <em>nombre</em> y <em>precio</em> son obligatorias.</p>
      <div class="nota-form mt-2 mb-2"><span class="num chico">${[...ENCABEZADOS, 'sku'].join(', ')}</span></div>
      <p class="texto-3 chico mb-2">Si deja <em>existencia</em> en blanco, el producto entra sin control de inventario.</p>
      <div class="fila envuelve">
        <label class="btn btn-pri">${ico('upload', 16)} Elegir archivo CSV<input type="file" accept=".csv,text/csv" hidden data-archivo></label>
        <button type="button" class="btn btn-fantasma" data-plantilla>${ico('download', 16)} Descargar plantilla</button>
      </div>
      <div class="mt-3" data-vista></div>`,
    pie: html`<button type="button" class="btn btn-sec" data-cerrar>Cancelar</button><button type="button" class="btn btn-pri" data-ok disabled>Importar</button>`,
  });
  m.el.querySelector('[data-plantilla]').addEventListener('click', () => descargar('plantilla_productos.csv',
    aCsv(ENCABEZADOS, [['Bota vaquera Roper café', 'Talla 9', 'Botas', '189.99', '98.00', '4', '', 'no'], ['Sombrero de palma', 'Talla 7', 'Sombreros', '69.99', '31.00', '8', '', 'no']])));
  m.el.querySelector('[data-archivo]').addEventListener('change', async (e) => {
    const archivo = e.target.files?.[0]; if (!archivo) return;
    const tabla = leerCsv(await archivo.text());
    const cab = (tabla.shift() || []).map((c) => normalizar(c).replace(/\s+/g, '_'));
    const col = (...nombres) => cab.findIndex((c) => nombres.includes(c));
    const i = { nombre: col('nombre', 'producto', 'name'), detalle: col('detalle', 'talla', 'variante'), categoria: col('categoria', 'category'), precio: col('precio', 'precio_venta', 'price'),
      costo: col('costo', 'cost'), stock: col('existencia', 'existencias', 'stock', 'cantidad'), codigo: col('codigo_barras', 'codigo', 'barcode'), incl: col('precio_incluye_impuesto', 'incluye_impuesto'), sku: col('sku', 'clave', 'clave_interna') };
    const vistaEl = m.el.querySelector('[data-vista]');
    if (i.nombre < 0 || i.precio < 0) { montar(vistaEl, html`<div class="error-form">${ico('circle-alert', 16)}<span>El archivo debe tener al menos las columnas "nombre" y "precio".</span></div>`); return; }
    filas = tabla.map((f) => ({
      nombre: (f[i.nombre] || '').trim(), detalle: i.detalle >= 0 ? f[i.detalle] : '', categoria: i.categoria >= 0 ? f[i.categoria] : '',
      precio: aCentavos(f[i.precio]), costo: i.costo >= 0 ? aCentavos(f[i.costo]) || 0 : 0,
      stock: i.stock >= 0 && String(f[i.stock] ?? '').trim() !== '' ? Number(f[i.stock]) || 0 : null,
      codigo: i.codigo >= 0 ? (f[i.codigo] || '').trim() : '', sku: i.sku >= 0 ? (f[i.sku] || '').trim() : '',
      incluye_impuesto: i.incl >= 0 && (f[i.incl] || '').trim() !== '' ? /^(si|sí|s|1|true|yes)$/i.test(f[i.incl].trim()) : null,
    })).filter((x) => x.nombre && x.precio != null && x.precio >= 0);
    const descartadas = tabla.length - filas.length;
    // Lo que ya está en el catálogo (misma clave, o mismo nombre, detalle y precio) no se vuelve a crear.
    const claves = new Set(estado.productos.map((p) => String(p.sku || '').toLowerCase()));
    const huella = (x) => `${normalizar(x.nombre)}|${normalizar(x.detalle || '')}|${x.precio}`;
    const existentes = new Set(estado.productos.map(huella));
    const yaEsta = (x) => (x.sku && claves.has(x.sku.toLowerCase())) || existentes.has(huella(x));
    const repetidas = filas.filter(yaEsta).length;
    filas = filas.filter((x) => !yaEsta(x));
    const conClave = filas.some((x) => x.sku);
    const sinImpuesto = filas.some((x) => x.incluye_impuesto == null);
    const sinStock = filas.filter((x) => x.stock == null).length;
    const imp = estado.config.impuesto_nombre;
    incluyeDefecto = !!estado.config.precios_incluyen_impuesto;
    const notas = [
      descartadas ? `${descartadas} renglón${descartadas === 1 ? '' : 'es'} sin nombre o precio se omitirá${descartadas === 1 ? '' : 'n'}` : '',
      repetidas ? `${repetidas} ya ${repetidas === 1 ? 'está' : 'están'} en el catálogo y no se repetirá${repetidas === 1 ? '' : 'n'}` : '',
      sinStock ? `${sinStock === filas.length ? 'todos entran' : `${sinStock} entran`} sin control de existencias` : '',
    ].filter(Boolean);
    montar(vistaEl, html`
      <p class="fuerte mb-2">${filas.length} producto${filas.length === 1 ? '' : 's'} listo${filas.length === 1 ? '' : 's'} para importar${notas.length ? html` <span class="texto-3 chico">(${notas.join(' · ')})</span>` : ''}</p>
      ${sinImpuesto && filas.length ? html`<div class="campo mb-2"><label>¿Los precios del archivo ya incluyen ${imp}?</label>
        <div class="segmento segmento-bloque" data-incluye>
          <button type="button" data-v="no" class="${incluyeDefecto ? '' : 'activo'}">No, el ${imp} se suma al cobrar</button>
          <button type="button" data-v="si" class="${incluyeDefecto ? 'activo' : ''}">Sí, ya lo incluyen</button>
        </div><span class="ayuda" data-ejemplo></span></div>` : ''}
      <div class="tabla-caja" style="max-height:260px;border:1px solid var(--linea)"><table class="tabla tabla-compacta">
        <thead><tr>${conClave ? html`<th>Clave</th>` : ''}<th>Nombre</th><th>Detalle</th><th>Categoría</th><th class="der">Precio</th><th class="der">Costo</th><th class="der">Exist.</th></tr></thead>
        <tbody>${filas.slice(0, 50).map((x) => html`<tr>${conClave ? html`<td class="texto-3 nowrap">${x.sku || 'nueva'}</td>` : ''}<td>${x.nombre}</td><td>${x.detalle}</td><td>${x.categoria}</td><td class="der num">${dinero(x.precio)}</td><td class="der num">${x.costo ? dinero(x.costo) : '—'}</td><td class="der num">${x.stock ?? '—'}</td></tr>`)}</tbody>
      </table></div>
      ${filas.length > 50 ? html`<p class="texto-3 chico mt-2">Se muestran los primeros 50 de ${filas.length}.</p>` : ''}`);
    const ejemplo = () => {
      const el = vistaEl.querySelector('[data-ejemplo]'); const x = filas.find((f) => f.incluye_impuesto == null && f.precio > 0);
      if (!el || !x) return;
      const cobra = incluyeDefecto ? x.precio : Math.round(x.precio * (1 + tasaBp() / 10000));
      el.textContent = `Ejemplo: "${x.nombre}" de ${dinero(x.precio)} → el cliente paga ${dinero(cobra)}.`;
    };
    ejemplo();
    vistaEl.querySelector('[data-incluye]')?.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-v]'); if (!b) return;
      incluyeDefecto = b.dataset.v === 'si';
      vistaEl.querySelectorAll('[data-incluye] button').forEach((x) => x.classList.toggle('activo', x === b));
      ejemplo();
    });
    m.el.querySelector('[data-ok]').disabled = !filas.length;
  });
  m.el.querySelector('[data-ok]').addEventListener('click', (e) => conCarga(e.currentTarget, async () => {
    const n = await importarProductos(filas.map((x) => ({ ...x, incluye_impuesto: x.incluye_impuesto ?? incluyeDefecto })));
    aviso(`${n} producto${n === 1 ? '' : 's'} importado${n === 1 ? '' : 's'}`); m.cerrar();
  }));
}
