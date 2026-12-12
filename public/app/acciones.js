// Acciones compartidas entre las vistas de la app: hoja de producto, escáner,
// código no encontrado y detalle de un turno de caja.
import { html, ico, abrirModal, confirmar, aviso, avisarError, conCarga, insignia, cargando, debounce, montar } from '../compartido/ui.js';
import {
  estado, tasaBp, zona, productoPorId, nombreCategoria, buscarPorCodigo, guardarProducto, eliminarProducto,
  consultarMovimientos, ventasDeTurno, obtenerTurno,
} from '../compartido/datos.js';
import {
  fotoProducto, hidratarFotos, insigniaStock, abrirEscaner, abrirFormularioProducto, abrirAjusteStock,
} from '../compartido/componentes.js';
import { dinero, precioNeto, precioFinal, margen, coincide, fechaHora, resumirTurno, METODOS } from '../compartido/calculos.js';
import { imprimir, htmlCorte } from '../compartido/recibo.js';

const TIPOS_MOV = {
  inicial: ['Existencia inicial', 'package-plus'], entrada: ['Entrada', 'package-plus'], salida: ['Salida', 'package-minus'],
  conteo: ['Conteo', 'clipboard-list'], venta: ['Venta', 'shopping-bag'], devolucion: ['Devolución', 'undo-2'],
};

/** Hoja con toda la información de un producto y sus acciones (editar, ajustar, eliminar). */
export function abrirHojaProducto(id) {
  const p = productoPorId(id);
  if (!p) { aviso('Ese producto ya no existe.', 'alerta'); return null; }
  const imp = estado.config.impuesto_nombre || 'impuesto';
  const neto = precioNeto(p, tasaBp()); const final = precioFinal(p, tasaBp());
  const mg = margen(neto, p.costo || 0);
  const reabrir = () => setTimeout(() => { if (productoPorId(id)) abrirHojaProducto(id); }, 220);

  const m = abrirModal({
    titulo: 'Producto', ancho: 'm',
    cuerpo: html`
      <div class="hoja-prod-cab mb-3">
        ${fotoProducto(p, 84)}
        <div class="crece">
          <h3>${p.nombre}</h3>
          <div class="chico texto-3 mt-1">${[p.detalle, nombreCategoria(p.categoria_id)].filter(Boolean).join(' · ')}</div>
          <div class="fila envuelve mt-1" style="gap:6px">${insigniaStock(p)}${p.activo === false ? insignia('No se vende', 'neutro') : ''}</div>
        </div>
      </div>
      <div class="resumen-precio">
        <div><span>El cliente paga</span><strong>${dinero(final)}</strong></div>
        <div><span>Costo</span><strong>${p.costo ? dinero(p.costo) : '—'}</strong></div>
        <div><span>Ganancia</span><strong class="${mg != null && mg < 0 ? 'negativo' : ''}">${p.costo ? `${dinero(neto - p.costo)} · ${mg == null ? '—' : mg.toFixed(0) + '%'}` : '—'}</strong></div>
      </div>
      <div class="datos-pares mt-2">
        <div><span>Precio capturado</span><strong>${dinero(p.precio)} ${p.gravable === false ? '(exento)' : p.incluye_impuesto ? `(con ${imp})` : `(+ ${imp})`}</strong></div>
        <div><span>Clave (SKU)</span><strong>${p.sku || '—'}</strong></div>
        <div><span>Código de barras</span><strong>${p.codigo || 'Sin código'}</strong></div>
        <div><span>Existencia</span><strong>${p.controla_stock ? `${p.stock ?? 0} (aviso en ${p.stock_minimo ?? 0})` : 'Sin control'}</strong></div>
      </div>
      <div class="acciones-2 mt-3">
        <button type="button" class="btn btn-pri btn-g" data-editar>${ico('pencil', 18)} Editar</button>
        <button type="button" class="btn btn-sec btn-g" data-ajustar>${ico('sliders-horizontal', 18)} Existencias</button>
      </div>
      <div class="form-seccion">Movimientos recientes</div>
      <div data-movs>${cargando('Cargando movimientos…')}</div>`,
    pie: html`
      <button type="button" class="btn btn-peligro-suave izq" data-eliminar>${ico('trash-2', 16)} Eliminar</button>
      <button type="button" class="btn btn-sec" data-cerrar>Cerrar</button>`,
  });
  hidratarFotos(m.el);

  consultarMovimientos({ productoId: id, cuantos: 8 }).then((movs) => {
    const caja = m.el.querySelector('[data-movs]');
    if (!caja) return;
    if (!movs.length) { montar(caja, html`<p class="chico texto-3">Aún no hay movimientos de existencias.</p>`); return; }
    montar(caja, movs.map((mv) => {
      const [nombre, icono] = TIPOS_MOV[mv.tipo] || [mv.tipo, 'boxes'];
      return html`<div class="mov-item">
        <span class="texto-3">${ico(icono, 16)}</span>
        <div class="crece"><div class="fuerte">${nombre}${mv.nota ? html` <span class="texto-3" style="font-weight:500">· ${mv.nota}</span>` : ''}</div>
          <div class="mini texto-3">${fechaHora(mv.fecha, zona())}${mv.quien ? ` · ${mv.quien}` : ''}</div></div>
        <span class="cant ${mv.cantidad < 0 ? 'negativo' : 'positivo'}">${mv.cantidad > 0 ? '+' : ''}${mv.cantidad}</span>
      </div>`;
    }));
  }).catch(() => {
    const caja = m.el.querySelector('[data-movs]');
    if (caja) montar(caja, html`<p class="chico texto-3">No se pudieron cargar los movimientos (sin conexión).</p>`);
  });

  m.el.querySelector('[data-editar]').addEventListener('click', () => {
    m.cerrar();
    abrirFormularioProducto({ producto: p, alGuardar: (nuevoId) => { if (nuevoId === id) reabrir(); } });
  });
  m.el.querySelector('[data-ajustar]').addEventListener('click', () => { m.cerrar(); abrirAjusteStock(p, { alGuardar: reabrir }); });
  m.el.querySelector('[data-eliminar]').addEventListener('click', async (e) => {
    const boton = e.currentTarget;
    const si = await confirmar({
      titulo: '¿Eliminar producto?', peligro: true, textoSi: 'Eliminar',
      mensaje: `"${p.nombre}${p.detalle ? ' · ' + p.detalle : ''}" dejará de aparecer en el catálogo y en la caja. Las ventas anteriores se conservan.`,
    });
    if (!si) return;
    await conCarga(boton, async () => { await eliminarProducto(id); aviso('Producto eliminado'); m.cerrar(); });
  });
  return m;
}

/** Abre la cámara; si el código existe muestra el producto, si no ofrece crearlo o asignarlo. */
export function escanear() {
  return abrirEscaner({
    titulo: 'Escanear producto',
    ayuda: 'Apunte al código de barras o a la etiqueta del producto',
    alLeer: (codigo) => {
      const p = buscarPorCodigo(codigo);
      setTimeout(() => (p ? abrirHojaProducto(p.id) : abrirCodigoNuevo(codigo)), 200);
      return true;
    },
  });
}

/** Código que no está en el catálogo: crear un producto con él o asignarlo a uno existente. */
export function abrirCodigoNuevo(codigo) {
  const m = abrirModal({
    titulo: 'Código sin registrar', ancho: 'ch',
    cuerpo: html`
      <p class="texto-2 mb-2">Este código todavía no pertenece a ningún producto.</p>
      <div class="codigo-grande mb-3">${codigo}</div>
      <div class="col">
        <button type="button" class="opcion-grande" data-crear>
          <span class="ico-circulo t-cuero">${ico('package-plus', 20)}</span>
          <div class="crece"><strong>Crear producto con este código</strong><span>Registre nombre, precio y existencia</span></div>
          ${ico('chevron-right', 18, 'flecha')}
        </button>
        <button type="button" class="opcion-grande" data-asignar>
          <span class="ico-circulo t-oro">${ico('barcode', 20)}</span>
          <div class="crece"><strong>Asignar a un producto existente</strong><span>Para productos que ya están en el catálogo</span></div>
          ${ico('chevron-right', 18, 'flecha')}
        </button>
        <button type="button" class="btn btn-fantasma" data-otro>${ico('scan-barcode', 18)} Escanear otro código</button>
      </div>`,
  });
  m.el.querySelector('[data-crear]').addEventListener('click', () => {
    m.cerrar();
    abrirFormularioProducto({ codigo, alGuardar: (id) => { if (id) setTimeout(() => abrirHojaProducto(id), 250); } });
  });
  m.el.querySelector('[data-asignar]').addEventListener('click', () => { m.cerrar(); abrirAsignarCodigo(codigo); });
  m.el.querySelector('[data-otro]').addEventListener('click', () => { m.cerrar(); setTimeout(escanear, 200); });
  return m;
}

function abrirAsignarCodigo(codigo) {
  const m = abrirModal({
    titulo: 'Asignar código', ancho: 'm',
    cuerpo: html`
      <p class="chico texto-2 mb-2">Elija el producto que llevará el código <strong>${codigo}</strong>.</p>
      <div class="buscador">${ico('search', 18)}
        <input class="entrada" type="search" placeholder="Buscar por nombre, talla o clave" autocomplete="off" data-q></div>
      <div class="lista lista-asignar" data-lista></div>`,
  });
  const lista = m.el.querySelector('[data-lista]');
  const pintar = () => {
    const q = m.el.querySelector('[data-q]').value;
    const hallados = estado.productos.filter((p) => coincide(p, q, nombreCategoria(p.categoria_id)))
      .sort((a, b) => (a.codigo ? 1 : 0) - (b.codigo ? 1 : 0)).slice(0, 60);
    montar(lista, hallados.length
      ? hallados.map((p) => html`
        <button type="button" class="lista-item" data-id="${p.id}">
          ${fotoProducto(p, 40)}
          <div class="crece"><div class="titulo"><span class="dos-lineas">${p.nombre}</span></div>
            <div class="sub dos-lineas">${[p.detalle, p.sku, p.codigo ? `código ${p.codigo}` : 'sin código'].filter(Boolean).join(' · ')}</div></div>
          ${ico('chevron-right', 16, 'flecha')}
        </button>`)
      : html`<p class="chico texto-3 centro" style="padding:22px 12px">Ningún producto coincide con la búsqueda.</p>`);
    hidratarFotos(lista);
  };
  m.el.querySelector('[data-q]').addEventListener('input', debounce(pintar, 120));
  lista.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    const p = productoPorId(b.dataset.id); if (!p) return;
    const si = await confirmar({
      titulo: 'Asignar código', textoSi: 'Asignar',
      mensaje: p.codigo
        ? `"${p.nombre}" ya tiene el código ${p.codigo}. ¿Reemplazarlo por ${codigo}?`
        : `¿Asignar el código ${codigo} a "${p.nombre}${p.detalle ? ' · ' + p.detalle : ''}"?`,
    });
    if (!si) return;
    try {
      await guardarProducto(p.id, { ...p, codigo });
      aviso('Código asignado al producto');
      m.cerrar();
      setTimeout(() => abrirHojaProducto(p.id), 220);
    } catch (err) { avisarError(err); }
  });
  pintar();
  return m;
}

/** Corte (parcial o final) de un turno de caja. */
export async function abrirDetalleTurno(turnoOId) {
  const m = abrirModal({ titulo: 'Corte de caja', ancho: 'm', cuerpo: cargando('Calculando el corte…') });
  try {
    const turno = typeof turnoOId === 'string' ? await obtenerTurno(turnoOId) : turnoOId;
    if (!turno) throw new Error('No se encontró el turno.');
    const ventas = await ventasDeTurno(turno.id);
    if (!document.contains(m.el)) return;
    const r = resumirTurno(turno, ventas);
    const cerrado = turno.estado === 'cerrado';
    const dif = turno.diferencia || 0;
    const fila = (a, b, clase = '') => html`<div class="${clase}"><span>${a}</span><span class="num">${b}</span></div>`;
    m.el.querySelector('.modal-cab h2').textContent = `${cerrado ? 'Corte' : 'Corte parcial'} · ${turno.caja_nombre}`;
    montar(m.el.querySelector('.modal-cuerpo'), html`
      <div class="fila envuelve mb-2">
        ${cerrado ? insignia('Turno cerrado', 'neutro', 'lock') : insignia('Turno abierto', 'ok', 'door-open')}
        ${cerrado ? (dif === 0 ? insignia('Sin diferencia', 'ok', 'circle-check') : insignia(`${dif > 0 ? 'Sobrante' : 'Faltante'} ${dinero(Math.abs(dif))}`, dif > 0 ? 'info' : 'peligro')) : ''}
      </div>
      <div class="datos-pares mb-3">
        <div><span>Apertura</span><strong>${fechaHora(turno.abierto, zona())}</strong></div>
        <div><span>Abrió</span><strong>${turno.abierto_por?.nombre || '—'}</strong></div>
        ${cerrado ? html`<div><span>Cierre</span><strong>${fechaHora(turno.cerrado, zona())}</strong></div>
          <div><span>Cerró</span><strong>${turno.cerrado_por?.nombre || '—'}</strong></div>` : ''}
      </div>
      <div class="form-seccion" style="margin-top:0">Ventas del turno</div>
      <div class="totales" style="border-top:0;padding-top:0;margin-top:0">
        ${fila('Transacciones', r.transacciones)}
        ${r.devoluciones ? fila('Devoluciones incluidas', dinero(r.devoluciones), 'negativo') : ''}
        ${Object.entries(r.por_metodo).filter(([, v]) => v).map(([k, v]) => fila(METODOS[k] || k, dinero(v)))}
        ${fila('Total vendido', dinero(r.total), 'gran-total')}
      </div>
      <div class="form-seccion">Efectivo en caja</div>
      <div class="totales" style="border-top:0;padding-top:0;margin-top:0">
        ${fila('Fondo inicial', dinero(turno.fondo_inicial))}
        ${fila('Ventas en efectivo', dinero(r.por_metodo.efectivo || 0))}
        ${r.entradas ? fila('Entradas de efectivo', dinero(r.entradas)) : ''}
        ${r.salidas ? fila('Salidas de efectivo', `−${dinero(r.salidas)}`) : ''}
        ${fila('Efectivo esperado', dinero(r.efectivo_esperado), 'fuerte')}
        ${cerrado ? fila('Efectivo contado', dinero(turno.efectivo_contado), 'fuerte') : ''}
      </div>
      ${(turno.movimientos || []).length ? html`
        <div class="form-seccion">Movimientos de efectivo</div>
        ${turno.movimientos.map((mv) => html`<div class="mov-item">
          <span class="texto-3">${ico(mv.tipo === 'entrada' ? 'arrow-down-to-line' : 'arrow-up-from-line', 16)}</span>
          <div class="crece"><div class="fuerte">${mv.motivo}</div><div class="mini texto-3">${fechaHora(mv.fecha, zona(), { soloHora: true })}${mv.quien ? ` · ${mv.quien}` : ''}</div></div>
          <span class="cant ${mv.tipo === 'entrada' ? 'positivo' : 'negativo'}" style="min-width:70px">${mv.tipo === 'entrada' ? '+' : '−'}${dinero(mv.monto)}</span>
        </div>`)}` : ''}
      ${turno.notas ? html`<p class="chico texto-2 mt-2">Notas: ${turno.notas}</p>` : ''}
      <div class="fila mt-3">
        <button type="button" class="btn btn-sec crece" data-imprimir>${ico('printer', 16)} Imprimir corte</button>
        <button type="button" class="btn btn-pri crece" data-cerrar>Cerrar</button>
      </div>`);
    m.el.querySelector('[data-imprimir]').addEventListener('click', () => imprimir(htmlCorte(turno, r)));
  } catch (e) {
    if (document.contains(m.el)) montar(m.el.querySelector('.modal-cuerpo'), html`<p class="texto-2">No se pudo cargar el corte. Revise la conexión e intente de nuevo.</p>`);
    console.error(e);
  }
}
