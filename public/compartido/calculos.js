// Cálculos puros de dinero, impuestos, fechas y reportes.
// Sin dependencias: se usa en las tres aplicaciones y en las pruebas (node --test).
// Todo el dinero se maneja en CENTAVOS enteros para evitar errores de redondeo.

export const ZONA_DEFECTO = 'America/Toronto';

// ── Dinero ──────────────────────────────────────────────────────────────────

/** Convierte "12.50", "12,50", "$1,250.00" o 12.5 a centavos (1250). Devuelve null si no es válido. */
export function aCentavos(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? Math.round(valor * 100) : null;
  if (valor == null) return null;
  let s = String(valor).trim().replace(/[$\s]/g, '');
  if (!s) return null;
  // "1.250,50" o "12,50" → coma decimal
  if (/,\d{1,2}$/.test(s) && !/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^-?\d*\.?\d*$/.test(s) || s === '-' || s === '.' || s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

const fmtDinero = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtEntero = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });

/** 125050 → "$1,250.50" */
export function dinero(centavos, { signo = true } = {}) {
  const c = Math.round(Number(centavos) || 0);
  const txt = fmtDinero.format(Math.abs(c) / 100);
  return (c < 0 ? '−' : '') + (signo ? '$' : '') + txt;
}

/** Versión corta para ejes y tarjetas: 1250000 → "$12.5 k" */
export function dineroCorto(centavos) {
  const v = (Number(centavos) || 0) / 100;
  const a = Math.abs(v);
  const s = v < 0 ? '−' : '';
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)} M`;
  if (a >= 1e4) return `${s}$${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)} k`;
  return `${s}$${fmtEntero.format(a)}`;
}

/** Centavos → texto para un campo de formulario ("12.50"). */
export function aCampo(centavos) {
  if (centavos == null || centavos === '') return '';
  return (Number(centavos) / 100).toFixed(2);
}

export function numero(n, decimales = 0) {
  return new Intl.NumberFormat('es-MX', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(Number(n) || 0);
}

/** En Canadá ya no circula el centavo: el efectivo se redondea al múltiplo de 5¢ más cercano. */
export function redondearEfectivo(centavos) {
  const signo = centavos < 0 ? -1 : 1;
  return signo * Math.round(Math.abs(centavos) / 5) * 5;
}

/** Margen sobre el precio de venta (sin impuesto), en %. */
export function margen(precioNeto, costo) {
  if (!precioNeto || precioNeto <= 0) return null;
  return ((precioNeto - (costo || 0)) / precioNeto) * 100;
}

/** Precio sin impuesto de un producto. */
export function precioNeto(producto, tasaBp) {
  const p = producto.precio || 0;
  if (producto.gravable !== false && producto.incluye_impuesto) return Math.round(p / (1 + tasaBp / 10000));
  return p;
}

/** Precio final al cliente (con impuesto) de un producto. */
export function precioFinal(producto, tasaBp) {
  const p = producto.precio || 0;
  if (producto.gravable !== false && !producto.incluye_impuesto) return p + Math.round((p * tasaBp) / 10000);
  return p;
}

// ── Ticket ──────────────────────────────────────────────────────────────────

/**
 * Calcula un ticket completo.
 * lineas: [{ cantidad, precio, descuento?, gravable?, incluye_impuesto?, costo? }]
 *   - precio: unitario en centavos tal como está capturado (con o sin impuesto)
 *   - descuento: descuento de la línea en centavos (sobre precio × cantidad)
 * opciones: { tasaBp, descuentoGlobal: { tipo: 'porcentaje'|'monto', valor } }
 *   - porcentaje: valor en % (10 = 10 %) · monto: valor en centavos
 * Devuelve { lineas: [...con neto, impuesto, total, descuento], subtotal, descuento, impuesto, total, costo, articulos }
 */
export function calcularTicket(lineas, { tasaBp = 0, descuentoGlobal = null } = {}) {
  const base = lineas.map((l) => {
    const bruto = Math.round((l.precio || 0) * (l.cantidad || 0));
    const descLinea = Math.min(Math.max(0, Math.round(l.descuento || 0)), Math.max(0, bruto));
    return { ...l, bruto, descLinea, importe: bruto - descLinea };
  });

  // Descuento global repartido proporcionalmente entre las líneas.
  const sumaImportes = base.reduce((s, l) => s + l.importe, 0);
  let descGlobal = 0;
  if (descuentoGlobal && descuentoGlobal.valor > 0 && sumaImportes > 0) {
    descGlobal = descuentoGlobal.tipo === 'porcentaje'
      ? Math.round((sumaImportes * Math.min(100, descuentoGlobal.valor)) / 100)
      : Math.min(Math.round(descuentoGlobal.valor), sumaImportes);
  }
  let restante = descGlobal;
  const partes = base.map((l) => {
    const parte = sumaImportes > 0 ? Math.floor((descGlobal * l.importe) / sumaImportes) : 0;
    restante -= parte;
    return parte;
  });
  // Los centavos sobrantes van a las líneas de mayor importe.
  const orden = base.map((l, i) => i).sort((a, b) => base[b].importe - base[a].importe);
  for (let k = 0; restante > 0 && orden.length; k = (k + 1) % orden.length) {
    const i = orden[k];
    if (partes[i] < base[i].importe) { partes[i] += 1; restante -= 1; }
    if (k === orden.length - 1 && orden.every((j) => partes[j] >= base[j].importe)) break;
  }

  let subtotal = 0, impuesto = 0, total = 0, costo = 0, descuento = 0, articulos = 0;
  const salida = base.map((l, i) => {
    const importe = l.importe - partes[i];
    const gravable = l.gravable !== false;
    let neto, imp, tot;
    if (!gravable || !tasaBp) { neto = importe; imp = 0; tot = importe; }
    else if (l.incluye_impuesto) { imp = importe - Math.round(importe / (1 + tasaBp / 10000)); neto = importe - imp; tot = importe; }
    else { neto = importe; imp = Math.round((importe * tasaBp) / 10000); tot = importe + imp; }
    const costoLinea = Math.round((l.costo || 0) * (l.cantidad || 0));
    subtotal += neto; impuesto += imp; total += tot; costo += costoLinea;
    descuento += l.descLinea + partes[i]; articulos += l.cantidad || 0;
    const { bruto, descLinea, importe: _i, ...resto } = l;
    return { ...resto, bruto, descuento: l.descLinea + partes[i], neto, impuesto: imp, total: tot, costo_total: costoLinea };
  });
  return { lineas: salida, subtotal, descuento, impuesto, total, costo, articulos };
}

/**
 * Resuelve los pagos de un ticket.
 * pagos: [{ metodo: 'efectivo'|'debito'|'credito'|'otro', monto, recibido? }]
 *   - monto: lo que el cliente entrega con ese método (en efectivo puede ser más que el total)
 * Devuelve { pagos: [{metodo, monto (aplicado), recibido, cambio}], redondeo, aCobrar, pagado, falta, cambio }
 */
export function resolverPagos(total, pagos, { redondeoEfectivo = true } = {}) {
  const limpios = (pagos || []).filter((p) => p && p.monto > 0);
  const noEfectivo = limpios.filter((p) => p.metodo !== 'efectivo').reduce((s, p) => s + p.monto, 0);
  const efectivo = limpios.filter((p) => p.metodo === 'efectivo').reduce((s, p) => s + p.monto, 0);
  const hayEfectivo = efectivo > 0;
  // El redondeo aplica solo a la parte que se paga en efectivo.
  const pendienteEfectivo = Math.max(0, total - noEfectivo);
  const redondeo = redondeoEfectivo && hayEfectivo ? redondearEfectivo(pendienteEfectivo) - pendienteEfectivo : 0;
  const aCobrar = total + redondeo;
  const entregado = noEfectivo + efectivo;
  const cambio = Math.max(0, hayEfectivo ? entregado - aCobrar : 0);
  const falta = Math.max(0, aCobrar - entregado);

  let cambioPendiente = cambio;
  const aplicados = limpios.map((p) => {
    if (p.metodo !== 'efectivo') return { metodo: p.metodo, monto: p.monto };
    const c = Math.min(cambioPendiente, p.monto);
    cambioPendiente -= c;
    return { metodo: 'efectivo', monto: p.monto - c, recibido: p.monto, cambio: c };
  });
  return { pagos: aplicados, redondeo, aCobrar, pagado: entregado - cambio, falta, cambio, sobraTarjeta: !hayEfectivo && entregado > aCobrar };
}

/** Sugerencias de billetes para cobrar en efectivo: exacto y siguientes múltiplos cómodos. */
export function sugerenciasEfectivo(aCobrar) {
  const s = new Set([aCobrar]);
  for (const m of [500, 1000, 2000, 5000, 10000]) {
    const v = Math.ceil(aCobrar / m) * m;
    if (v > aCobrar) s.add(v);
  }
  return [...s].sort((a, b) => a - b).slice(0, 5);
}

// ── Fechas en la zona horaria de la tienda ─────────────────────────────────

function partes(fecha, zona) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const o = {};
  for (const p of f.formatToParts(fecha)) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return o;
}

/** Día local "YYYY-MM-DD" de una fecha, en la zona de la tienda. */
export function diaLocal(fecha = new Date(), zona = ZONA_DEFECTO) {
  const p = partes(fecha, zona);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function horaLocal(fecha = new Date(), zona = ZONA_DEFECTO) {
  return partes(fecha, zona).hour;
}

/** Instante (Date) en que comienza el día "YYYY-MM-DD" en la zona de la tienda. */
export function inicioDeDia(dia, zona = ZONA_DEFECTO) {
  const [y, m, d] = dia.split('-').map(Number);
  let t = Date.UTC(y, m - 1, d, 0, 0, 0);
  // Ajusta por el desfase de la zona (dos pasadas cubren los cambios de horario).
  for (let i = 0; i < 2; i++) {
    const p = partes(new Date(t), zona);
    const visto = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    t -= visto - Date.UTC(y, m - 1, d, 0, 0, 0);
  }
  return new Date(t);
}

/** Suma días a un "YYYY-MM-DD". */
export function sumarDias(dia, n) {
  const [y, m, d] = dia.split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d + n));
  return f.toISOString().slice(0, 10);
}

export function diasEntre(desde, hasta) {
  const lista = [];
  for (let d = desde; d <= hasta && lista.length < 800; d = sumarDias(d, 1)) lista.push(d);
  return lista;
}

/** Rangos predefinidos para reportes. Devuelve { desde, hasta } en días locales. */
export function rangoPredefinido(clave, zona = ZONA_DEFECTO, ahora = new Date()) {
  const hoy = diaLocal(ahora, zona);
  const [y, m] = hoy.split('-').map(Number);
  switch (clave) {
    case 'hoy': return { desde: hoy, hasta: hoy };
    case 'ayer': { const a = sumarDias(hoy, -1); return { desde: a, hasta: a }; }
    case '7d': return { desde: sumarDias(hoy, -6), hasta: hoy };
    case '30d': return { desde: sumarDias(hoy, -29), hasta: hoy };
    case 'mes': return { desde: `${y}-${String(m).padStart(2, '0')}-01`, hasta: hoy };
    case 'mes_pasado': {
      const fin = sumarDias(`${y}-${String(m).padStart(2, '0')}-01`, -1);
      return { desde: fin.slice(0, 8) + '01', hasta: fin };
    }
    case 'anio': return { desde: `${y}-01-01`, hasta: hoy };
    default: return { desde: hoy, hasta: hoy };
  }
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "2026-12-11" → "11 dic" (o "vie 11 dic" con diaSemana). */
export function diaCorto(dia, { diaSemana = false, anio = false } = {}) {
  const [y, m, d] = dia.split('-').map(Number);
  const ds = diaSemana ? DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + ' ' : '';
  return `${ds}${d} ${MESES[m - 1]}${anio ? ' ' + y : ''}`;
}

export function aFecha(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v === 'number') return new Date(v);
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  return new Date(v);
}

/** Fecha y hora legibles en la zona de la tienda: "11 dic 2026, 3:45 p. m." */
export function fechaHora(v, zona = ZONA_DEFECTO, { soloHora = false, soloFecha = false } = {}) {
  const f = aFecha(v);
  if (!f || isNaN(f)) return '—';
  const op = soloHora
    ? { hour: 'numeric', minute: '2-digit' }
    : soloFecha
      ? { day: 'numeric', month: 'short', year: 'numeric' }
      : { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' };
  return new Intl.DateTimeFormat('es-MX', { timeZone: zona, hour12: true, ...op }).format(f);
}

/** "hace 5 min", "hace 2 h", o la fecha si es más antiguo. */
export function haceCuanto(v, zona = ZONA_DEFECTO, ahora = Date.now()) {
  const f = aFecha(v);
  if (!f) return '';
  const s = Math.max(0, Math.round((ahora - f.getTime()) / 1000));
  if (s < 45) return 'ahora';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400 && diaLocal(f, zona) === diaLocal(new Date(ahora), zona)) return `hace ${Math.round(s / 3600)} h`;
  return fechaHora(f, zona);
}

// ── Texto ───────────────────────────────────────────────────────────────────

/** Normaliza para búsquedas: minúsculas y sin acentos. */
export function normalizar(texto) {
  return String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

/** ¿El producto coincide con todas las palabras de la búsqueda? */
export function coincide(producto, consulta, nombreCategoria = '') {
  const q = normalizar(consulta);
  if (!q) return true;
  const pajar = normalizar(`${producto.nombre} ${producto.detalle || ''} ${producto.sku || ''} ${producto.codigo || ''} ${nombreCategoria}`);
  return q.split(/\s+/).every((palabra) => pajar.includes(palabra));
}

export function estadoStock(p) {
  if (!p.controla_stock) return 'sin_control';
  if ((p.stock || 0) <= 0) return 'agotado';
  if ((p.stock || 0) <= (p.stock_minimo || 0)) return 'bajo';
  return 'ok';
}

export const METODOS = { efectivo: 'Efectivo', debito: 'Débito', credito: 'Crédito', otro: 'Otro' };

// ── Reportes ────────────────────────────────────────────────────────────────

/**
 * Resume una lista de documentos de venta/devolución.
 * Las devoluciones traen importes negativos, así que todo se suma directo.
 */
export function resumirVentas(docs, { categorias = [] } = {}) {
  const nombreCat = new Map(categorias.map((c) => [c.id, c.nombre]));
  const r = {
    ventas_brutas: 0, devoluciones: 0, ventas_netas: 0, subtotal: 0, impuesto: 0, costo: 0, utilidad: 0,
    descuentos: 0, redondeo: 0, transacciones: 0, num_devoluciones: 0, articulos: 0, ticket_promedio: 0, margen: null,
    por_dia: new Map(), por_hora: Array.from({ length: 24 }, (_, h) => ({ hora: h, total: 0, transacciones: 0 })),
    por_metodo: new Map(), por_categoria: new Map(), por_producto: new Map(), por_empleado: new Map(), por_caja: new Map(),
  };
  const acum = (mapa, clave, inicial) => { if (!mapa.has(clave)) mapa.set(clave, inicial()); return mapa.get(clave); };

  for (const v of docs) {
    const esVenta = v.tipo !== 'devolucion';
    r.ventas_netas += v.total || 0;
    r.subtotal += v.subtotal || 0;
    r.impuesto += v.impuesto || 0;
    r.costo += v.costo_total || 0;
    r.redondeo += v.redondeo || 0;
    if (esVenta) { r.ventas_brutas += v.total || 0; r.transacciones += 1; r.descuentos += v.descuento || 0; }
    else { r.devoluciones += v.total || 0; r.num_devoluciones += 1; }

    const d = acum(r.por_dia, v.dia, () => ({ dia: v.dia, total: 0, subtotal: 0, utilidad: 0, transacciones: 0 }));
    d.total += v.total || 0; d.subtotal += v.subtotal || 0; d.utilidad += (v.subtotal || 0) - (v.costo_total || 0);
    if (esVenta) d.transacciones += 1;

    if (typeof v.hora === 'number' && r.por_hora[v.hora]) {
      r.por_hora[v.hora].total += v.total || 0;
      if (esVenta) r.por_hora[v.hora].transacciones += 1;
    }
    for (const p of v.pagos || []) {
      const m = acum(r.por_metodo, p.metodo, () => ({ metodo: p.metodo, nombre: METODOS[p.metodo] || p.metodo, total: 0, pagos: 0 }));
      m.total += p.monto || 0; m.pagos += 1;
    }
    const e = acum(r.por_empleado, v.empleado_nombre || '—', () => ({ id: v.empleado_id, nombre: v.empleado_nombre || 'Sin nombre', total: 0, transacciones: 0 }));
    e.total += v.total || 0; if (esVenta) e.transacciones += 1;
    const c = acum(r.por_caja, v.caja_id || '—', () => ({ id: v.caja_id, nombre: v.caja_nombre || 'Sin caja', total: 0, transacciones: 0 }));
    c.total += v.total || 0; if (esVenta) c.transacciones += 1;

    for (const it of v.items || []) {
      r.articulos += it.cantidad || 0;
      const idCat = it.categoria_id || '';
      const cat = acum(r.por_categoria, idCat, () => ({ id: idCat, nombre: nombreCat.get(idCat) || 'Sin categoría', neto: 0, cantidad: 0, utilidad: 0 }));
      const costoIt = it.costo_total != null ? it.costo_total : Math.round((it.costo || 0) * (it.cantidad || 0));
      cat.neto += it.neto || 0; cat.cantidad += it.cantidad || 0; cat.utilidad += (it.neto || 0) - costoIt;
      const clave = it.producto_id || `libre:${it.nombre}`;
      const pr = acum(r.por_producto, clave, () => ({ id: it.producto_id || null, nombre: it.nombre, detalle: it.detalle || '', cantidad: 0, neto: 0, utilidad: 0 }));
      pr.cantidad += it.cantidad || 0; pr.neto += it.neto || 0; pr.utilidad += (it.neto || 0) - costoIt;
    }
  }
  r.utilidad = r.subtotal - r.costo;
  r.margen = r.subtotal > 0 ? (r.utilidad / r.subtotal) * 100 : null;
  r.ticket_promedio = r.transacciones ? Math.round(r.ventas_brutas / r.transacciones) : 0;
  const orden = (mapa, campo) => [...mapa.values()].sort((a, b) => b[campo] - a[campo]);
  return {
    ...r,
    por_dia: [...r.por_dia.values()].sort((a, b) => a.dia.localeCompare(b.dia)),
    por_metodo: orden(r.por_metodo, 'total'),
    por_categoria: orden(r.por_categoria, 'neto'),
    por_producto: orden(r.por_producto, 'neto'),
    por_empleado: orden(r.por_empleado, 'total'),
    por_caja: orden(r.por_caja, 'total'),
  };
}

/** Resumen de un turno de caja a partir de sus ventas y movimientos. */
export function resumirTurno(turno, ventas) {
  const porMetodo = { efectivo: 0, debito: 0, credito: 0, otro: 0 };
  let total = 0, transacciones = 0, devoluciones = 0, redondeo = 0;
  for (const v of ventas) {
    total += v.total || 0; redondeo += v.redondeo || 0;
    if (v.tipo === 'devolucion') devoluciones += v.total || 0; else transacciones += 1;
    for (const p of v.pagos || []) porMetodo[p.metodo] = (porMetodo[p.metodo] || 0) + (p.monto || 0);
  }
  let entradas = 0, salidas = 0;
  for (const m of turno.movimientos || []) { if (m.tipo === 'entrada') entradas += m.monto; else salidas += m.monto; }
  const efectivo_esperado = (turno.fondo_inicial || 0) + porMetodo.efectivo + entradas - salidas;
  return { total, transacciones, devoluciones, redondeo, por_metodo: porMetodo, entradas, salidas, efectivo_esperado };
}

/** Convierte filas a CSV (con BOM para que Excel respete los acentos). */
export function aCsv(encabezados, filas) {
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; // evita fórmulas al abrir en Excel
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [encabezados, ...filas].map((f) => f.map(esc).join(',')).join('\r\n');
}

/** Lee un CSV sencillo (comas o punto y coma, comillas dobles). Devuelve arreglo de filas. */
export function leerCsv(texto) {
  const t = String(texto).replace(/^﻿/, '');
  const primera = t.split(/\r?\n/, 1)[0] || '';
  const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : ',';
  const filas = []; let fila = []; let campo = ''; let enComillas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (enComillas) {
      if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else enComillas = false; }
      else campo += ch;
    } else if (ch === '"') enComillas = true;
    else if (ch === sep) { fila.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some((c) => c.trim() !== '')) filas.push(fila);
      fila = [];
    } else campo += ch;
  }
  fila.push(campo);
  if (fila.some((c) => c.trim() !== '')) filas.push(fila);
  return filas;
}
