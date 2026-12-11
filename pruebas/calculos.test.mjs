import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aCentavos, dinero, redondearEfectivo, calcularTicket, resolverPagos, sugerenciasEfectivo,
  diaLocal, inicioDeDia, sumarDias, rangoPredefinido, resumirVentas, resumirTurno, aCsv, leerCsv,
  precioNeto, precioFinal, coincide, estadoStock,
} from '../public/compartido/calculos.js';

test('aCentavos entiende distintos formatos', () => {
  assert.equal(aCentavos('12.50'), 1250);
  assert.equal(aCentavos('12,50'), 1250);
  assert.equal(aCentavos('$1,250.00'), 125000);
  assert.equal(aCentavos('1.250,5'), 125050);
  assert.equal(aCentavos(19.99), 1999);
  assert.equal(aCentavos('0.1'), 10);
  assert.equal(aCentavos(''), null);
  assert.equal(aCentavos('abc'), null);
  assert.equal(aCentavos('-5'), -500);
});

test('dinero da formato', () => {
  assert.equal(dinero(125050), '$1,250.50');
  assert.equal(dinero(-500), '−$5.00');
  assert.equal(dinero(0), '$0.00');
});

test('redondeo de efectivo a 5 centavos', () => {
  assert.equal(redondearEfectivo(1001), 1000);
  assert.equal(redondearEfectivo(1002), 1000);
  assert.equal(redondearEfectivo(1003), 1005);
  assert.equal(redondearEfectivo(1004), 1005);
  assert.equal(redondearEfectivo(1005), 1005);
  assert.equal(redondearEfectivo(-1003), -1005);
});

test('ticket con impuesto no incluido (HST 13 %)', () => {
  const t = calcularTicket([{ cantidad: 2, precio: 10000, costo: 6000 }], { tasaBp: 1300 });
  assert.equal(t.subtotal, 20000);
  assert.equal(t.impuesto, 2600);
  assert.equal(t.total, 22600);
  assert.equal(t.costo, 12000);
  assert.equal(t.articulos, 2);
});

test('ticket con impuesto incluido', () => {
  const t = calcularTicket([{ cantidad: 1, precio: 11300, incluye_impuesto: true }], { tasaBp: 1300 });
  assert.equal(t.total, 11300);
  assert.equal(t.impuesto, 1300);
  assert.equal(t.subtotal, 10000);
});

test('artículo exento no lleva impuesto', () => {
  const t = calcularTicket([{ cantidad: 1, precio: 5000, gravable: false }, { cantidad: 1, precio: 5000 }], { tasaBp: 1300 });
  assert.equal(t.impuesto, 650);
  assert.equal(t.total, 10650);
});

test('descuento global por porcentaje se reparte sin perder centavos', () => {
  const t = calcularTicket(
    [{ cantidad: 1, precio: 3333 }, { cantidad: 1, precio: 3333 }, { cantidad: 1, precio: 3334 }],
    { tasaBp: 0, descuentoGlobal: { tipo: 'porcentaje', valor: 10 } },
  );
  assert.equal(t.descuento, 1000);
  assert.equal(t.total, 9000);
  assert.equal(t.lineas.reduce((s, l) => s + l.total, 0), 9000);
});

test('descuento por monto nunca supera el total', () => {
  const t = calcularTicket([{ cantidad: 1, precio: 1000 }], { tasaBp: 1300, descuentoGlobal: { tipo: 'monto', valor: 5000 } });
  assert.equal(t.total, 0);
  assert.equal(t.descuento, 1000);
});

test('descuento de línea + global', () => {
  const t = calcularTicket([{ cantidad: 2, precio: 5000, descuento: 1000 }], { tasaBp: 1300, descuentoGlobal: { tipo: 'monto', valor: 900 } });
  assert.equal(t.subtotal, 8100);
  assert.equal(t.impuesto, 1053);
  assert.equal(t.descuento, 1900);
});

test('pago en efectivo redondea y da cambio', () => {
  const r = resolverPagos(2262, [{ metodo: 'efectivo', monto: 4000 }]);
  assert.equal(r.redondeo, -2);
  assert.equal(r.aCobrar, 2260);
  assert.equal(r.cambio, 1740);
  assert.equal(r.falta, 0);
  assert.deepEqual(r.pagos, [{ metodo: 'efectivo', monto: 2260, recibido: 4000, cambio: 1740 }]);
});

test('pago con tarjeta no redondea', () => {
  const r = resolverPagos(2262, [{ metodo: 'debito', monto: 2262 }]);
  assert.equal(r.redondeo, 0);
  assert.equal(r.falta, 0);
  assert.equal(r.cambio, 0);
});

test('pago mixto: redondea solo la parte en efectivo', () => {
  const r = resolverPagos(10003, [{ metodo: 'credito', monto: 5000 }, { metodo: 'efectivo', monto: 6000 }]);
  assert.equal(r.aCobrar, 10005);
  assert.equal(r.cambio, 995);
  assert.equal(r.pagos.reduce((s, p) => s + p.monto, 0), 10005);
});

test('pago insuficiente reporta lo que falta', () => {
  const r = resolverPagos(5000, [{ metodo: 'efectivo', monto: 2000 }]);
  assert.equal(r.falta, 3000);
});

test('sugerencias de efectivo', () => {
  assert.deepEqual(sugerenciasEfectivo(2260), [2260, 2500, 3000, 4000, 5000]);
});

test('precio neto y final', () => {
  assert.equal(precioFinal({ precio: 10000 }, 1300), 11300);
  assert.equal(precioFinal({ precio: 11300, incluye_impuesto: true }, 1300), 11300);
  assert.equal(precioNeto({ precio: 11300, incluye_impuesto: true }, 1300), 10000);
  assert.equal(precioFinal({ precio: 10000, gravable: false }, 1300), 10000);
});

test('fechas en la zona de la tienda', () => {
  // 2026-12-12 03:30 UTC todavía es 11 de diciembre en Toronto (UTC−5)
  assert.equal(diaLocal(new Date('2026-12-12T03:30:00Z'), 'America/Toronto'), '2026-12-11');
  assert.equal(inicioDeDia('2026-12-11', 'America/Toronto').toISOString(), '2026-12-11T05:00:00.000Z');
  // Horario de verano (UTC−4)
  assert.equal(inicioDeDia('2026-07-01', 'America/Toronto').toISOString(), '2026-07-01T04:00:00.000Z');
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  const r = rangoPredefinido('mes_pasado', 'America/Toronto', new Date('2026-12-11T15:00:00Z'));
  assert.deepEqual(r, { desde: '2026-11-01', hasta: '2026-11-30' });
});

test('búsqueda sin acentos y estado de existencias', () => {
  assert.ok(coincide({ nombre: 'Sombrero Tejana Café', sku: 'RS-00012' }, 'tejana cafe'));
  assert.ok(coincide({ nombre: 'Bota', sku: 'RS-00012' }, 'rs-00012'));
  assert.ok(!coincide({ nombre: 'Bota' }, 'cinturon'));
  assert.equal(estadoStock({ controla_stock: true, stock: 0, stock_minimo: 2 }), 'agotado');
  assert.equal(estadoStock({ controla_stock: true, stock: 2, stock_minimo: 2 }), 'bajo');
  assert.equal(estadoStock({ controla_stock: true, stock: 9, stock_minimo: 2 }), 'ok');
  assert.equal(estadoStock({ controla_stock: false }), 'sin_control');
});

test('resumen de ventas con devolución', () => {
  const docs = [
    { tipo: 'venta', dia: '2026-12-10', hora: 10, total: 11300, subtotal: 10000, impuesto: 1300, costo_total: 6000, descuento: 0, empleado_id: 'e1', empleado_nombre: 'Ana', caja_id: 'c1', caja_nombre: 'Caja 1',
      pagos: [{ metodo: 'efectivo', monto: 11300 }], items: [{ producto_id: 'p1', nombre: 'Bota', categoria_id: 'k1', cantidad: 1, neto: 10000, costo_total: 6000 }] },
    { tipo: 'venta', dia: '2026-12-11', hora: 15, total: 5650, subtotal: 5000, impuesto: 650, costo_total: 2000, descuento: 500, empleado_id: 'e1', empleado_nombre: 'Ana', caja_id: 'c1', caja_nombre: 'Caja 1',
      pagos: [{ metodo: 'debito', monto: 5650 }], items: [{ producto_id: 'p2', nombre: 'Cinturón', categoria_id: 'k2', cantidad: 1, neto: 5000, costo_total: 2000 }] },
    { tipo: 'devolucion', dia: '2026-12-11', hora: 16, total: -11300, subtotal: -10000, impuesto: -1300, costo_total: -6000, empleado_id: 'e1', empleado_nombre: 'Ana', caja_id: 'c1', caja_nombre: 'Caja 1',
      pagos: [{ metodo: 'efectivo', monto: -11300 }], items: [{ producto_id: 'p1', nombre: 'Bota', categoria_id: 'k1', cantidad: -1, neto: -10000, costo_total: -6000 }] },
  ];
  const r = resumirVentas(docs, { categorias: [{ id: 'k1', nombre: 'Botas' }, { id: 'k2', nombre: 'Cinturones' }] });
  assert.equal(r.ventas_brutas, 16950);
  assert.equal(r.devoluciones, -11300);
  assert.equal(r.ventas_netas, 5650);
  assert.equal(r.transacciones, 2);
  assert.equal(r.utilidad, 3000);
  assert.equal(r.ticket_promedio, 8475);
  assert.equal(r.por_dia.length, 2);
  assert.equal(r.por_categoria[0].nombre, 'Cinturones');
  assert.equal(r.por_metodo.find((m) => m.metodo === 'efectivo').total, 0);
  assert.equal(r.por_producto.find((p) => p.id === 'p1').cantidad, 0);
});

test('resumen de turno calcula el efectivo esperado', () => {
  const turno = { fondo_inicial: 10000, movimientos: [{ tipo: 'salida', monto: 2000 }, { tipo: 'entrada', monto: 500 }] };
  const ventas = [
    { tipo: 'venta', total: 2262, redondeo: -2, pagos: [{ metodo: 'efectivo', monto: 2260 }] },
    { tipo: 'venta', total: 5000, pagos: [{ metodo: 'credito', monto: 5000 }] },
  ];
  const r = resumirTurno(turno, ventas);
  assert.equal(r.efectivo_esperado, 10000 + 2260 + 500 - 2000);
  assert.equal(r.transacciones, 2);
  assert.equal(r.por_metodo.credito, 5000);
});

test('CSV de ida y vuelta', () => {
  const csv = aCsv(['nombre', 'precio'], [['Bota "Roper", café', '129.99'], ['=SUMA(A1)', '1']]);
  const filas = leerCsv(csv);
  assert.deepEqual(filas[0], ['nombre', 'precio']);
  assert.deepEqual(filas[1], ['Bota "Roper", café', '129.99']);
  assert.equal(filas[2][0], "'=SUMA(A1)");
  assert.deepEqual(leerCsv('a;b\n1;2\n'), [['a', 'b'], ['1', '2']]);
});
