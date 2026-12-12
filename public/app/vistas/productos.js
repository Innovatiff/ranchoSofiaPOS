// Productos: búsqueda, filtros y lista en vivo del catálogo.
import { html, ico, montar, vacio, insignia, debounce } from '../../compartido/ui.js';
import { estado, tasaBp, alCambiar, nombreCategoria } from '../../compartido/datos.js';
import { fotoProducto, hidratarFotos, insigniaStock, abrirFormularioProducto } from '../../compartido/componentes.js';
import { dinero, precioFinal, coincide, estadoStock } from '../../compartido/calculos.js';
import { abrirHojaProducto } from '../acciones.js';

const FILTROS = [
  { id: 'todos', nombre: 'Todos' },
  { id: 'bajo', nombre: 'Stock bajo', icono: 'triangle-alert' },
  { id: 'agotado', nombre: 'Agotados', icono: 'circle-x' },
  { id: 'inactivo', nombre: 'Inactivos' },
];
const LIMITE = 250;

// Se conserva entre visitas a la pestaña.
const memoria = { q: '', cat: '', filtro: 'todos' };

export function vistaProductos(el, params) {
  const f = params?.get('f');
  if (f && FILTROS.some((x) => x.id === f)) { memoria.filtro = f; memoria.cat = ''; memoria.q = ''; }

  montar(el, html`
    <div class="barra-fija">
      <div class="buscador">${ico('search', 18)}
        <input class="entrada" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off"
          placeholder="Buscar nombre, talla o código" value="${memoria.q}" data-q aria-label="Buscar productos">
        <button type="button" class="btn-icono limpiar" data-limpiar aria-label="Borrar búsqueda" ${memoria.q ? '' : 'hidden'}>${ico('x', 18)}</button>
      </div>
      <div class="chips" data-filtros></div>
      <div class="chips" data-categorias></div>
    </div>
    <div class="cuenta-lista" data-cuenta></div>
    <div data-lista></div>
    <button type="button" class="flotante" data-nuevo>${ico('plus', 20)} Nuevo</button>`);
  const $ = (s) => el.querySelector(s);

  const cumpleFiltro = (p) => {
    switch (memoria.filtro) {
      case 'bajo': return p.activo !== false && estadoStock(p) === 'bajo';
      case 'agotado': return p.activo !== false && estadoStock(p) === 'agotado';
      case 'inactivo': return p.activo === false;
      default: return true;
    }
  };

  const pintarChips = () => {
    const cuentas = Object.fromEntries(FILTROS.map((x) => [x.id, 0]));
    const guardado = memoria.filtro;
    for (const x of FILTROS) { memoria.filtro = x.id; cuentas[x.id] = estado.productos.filter(cumpleFiltro).length; }
    memoria.filtro = guardado;
    montar($('[data-filtros]'), FILTROS.map((x) => html`
      <button type="button" class="chip ${memoria.filtro === x.id ? 'activo' : ''}" data-filtro="${x.id}">
        ${x.icono ? ico(x.icono, 14) : ''}${x.nombre}<span class="cuenta">${cuentas[x.id]}</span></button>`));
    const usadas = new Set(estado.productos.map((p) => p.categoria_id || ''));
    if (memoria.cat && !usadas.has(memoria.cat)) memoria.cat = '';
    montar($('[data-categorias]'), html`
      <button type="button" class="chip ${memoria.cat === '' ? 'activo' : ''}" data-cat="">Todas las categorías</button>
      ${estado.categorias.filter((c) => usadas.has(c.id)).map((c) => html`
        <button type="button" class="chip ${memoria.cat === c.id ? 'activo' : ''}" data-cat="${c.id}">
          <span class="punto" style="background:${c.color || '#8b5a33'}"></span>${c.nombre}</button>`)}`);
    $('[data-filtros] .activo')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const pintarLista = () => {
    const hallados = estado.productos.filter((p) => cumpleFiltro(p)
      && (!memoria.cat || p.categoria_id === memoria.cat)
      && coincide(p, memoria.q, nombreCategoria(p.categoria_id)));
    const total = estado.productos.length;
    montar($('[data-cuenta]'), html`<span>${hallados.length === total ? `${total} producto${total === 1 ? '' : 's'}` : `${hallados.length} de ${total} productos`}</span>`);
    const lista = $('[data-lista]');
    if (!total) {
      montar(lista, html`<div class="tarjeta">${vacio({
        icono: 'package', titulo: 'Aún no hay productos',
        texto: 'Registre su primer producto. Puede tomarle una foto y, si tiene código de barras, escanearlo.',
        accion: html`<button type="button" class="btn btn-pri" data-nuevo>${ico('plus', 18)} Registrar producto</button>`,
      })}</div>`);
      return;
    }
    if (!hallados.length) {
      montar(lista, html`<div class="tarjeta">${vacio({
        icono: 'search', titulo: 'Sin resultados',
        texto: memoria.q ? `Ningún producto coincide con “${memoria.q}”.` : 'No hay productos con este filtro.',
        accion: html`<button type="button" class="btn btn-sec" data-quitar-filtros>Quitar filtros</button>`,
      })}</div>`);
      return;
    }
    montar(lista, html`
      <div class="tarjeta"><div class="lista">${hallados.slice(0, LIMITE).map((p) => html`
        <button type="button" class="lista-item prod-item ${p.activo === false ? 'inactivo' : ''}" data-producto="${p.id}">
          ${fotoProducto(p, 48)}
          <div class="crece">
            <div class="titulo"><span class="dos-lineas">${p.nombre}</span></div>
            <div class="sub">${p.detalle ? html`<span class="corta">${p.detalle}</span>` : ''}
              ${p.activo === false ? insignia('Inactivo', 'neutro') : insigniaStock(p)}</div>
          </div>
          <div class="monto precio">${dinero(precioFinal(p, tasaBp()))}<small>${p.codigo ? html`${ico('barcode', 12)} con código` : p.sku || ''}</small></div>
        </button>`)}</div></div>
      ${hallados.length > LIMITE ? html`<p class="chico texto-3 centro mt-2">Se muestran los primeros ${LIMITE}. Escriba en el buscador para encontrar los demás.</p>` : ''}
      <div class="espacio-flotante" aria-hidden="true"></div>`);
    hidratarFotos(lista);
  };

  const pintar = () => { pintarChips(); pintarLista(); };

  $('[data-q]').addEventListener('input', debounce((e) => {
    memoria.q = e.target.value; $('[data-limpiar]').hidden = !memoria.q; pintarLista();
  }, 140));
  el.addEventListener('click', (e) => {
    const prod = e.target.closest('[data-producto]');
    const filtro = e.target.closest('[data-filtro]');
    const cat = e.target.closest('[data-cat]');
    if (prod) abrirHojaProducto(prod.dataset.producto);
    else if (filtro) { memoria.filtro = filtro.dataset.filtro; pintar(); }
    else if (cat) { memoria.cat = cat.dataset.cat; pintar(); }
    else if (e.target.closest('[data-nuevo]')) abrirFormularioProducto({ alGuardar: (id) => { if (id) setTimeout(() => abrirHojaProducto(id), 250); } });
    else if (e.target.closest('[data-limpiar]')) { memoria.q = ''; $('[data-q]').value = ''; $('[data-limpiar]').hidden = true; pintarLista(); $('[data-q]').focus(); }
    else if (e.target.closest('[data-quitar-filtros]')) { memoria.q = ''; memoria.cat = ''; memoria.filtro = 'todos'; $('[data-q]').value = ''; $('[data-limpiar]').hidden = true; pintar(); }
  });

  pintar();
  const bajas = [alCambiar('productos', pintar), alCambiar('categorias', pintar)];
  return () => bajas.forEach((b) => b());
}
