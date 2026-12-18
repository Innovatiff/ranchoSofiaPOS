// Capa de datos de Rancho Sofía POS.
// Toda la lógica de negocio (ventas, existencias, turnos, usuarios) vive aquí y
// la comparten el Backoffice, la Caja y la App del gerente.
import {
  auth, db, crearCuentaAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  createUserWithEmailAndPassword, sendPasswordResetEmail,
} from './firebase.js';
import {
  collection, doc, getDoc, getDocs, getDocFromCache, setDoc, updateDoc, onSnapshot, query, where,
  orderBy, limit, startAfter, writeBatch, increment, arrayUnion, Timestamp,
} from '../vendor/firebase/firebase-firestore.js';
import {
  calcularTicket, resolverPagos, redondearEfectivo, diaLocal, horaLocal, inicioDeDia, sumarDias,
  normalizar, resumirTurno, dinero, ZONA_DEFECTO, METODOS,
} from './calculos.js';

export class ErrorPOS extends Error {}

// ── Estado compartido en memoria ────────────────────────────────────────────

export const CONFIG_DEFECTO = {
  nombre: 'Rancho Sofía',
  giro: 'Tienda vaquera',
  direccion: '',
  ciudad: 'Leamington, ON',
  telefono: '',
  num_fiscal: '',
  impuesto_nombre: 'HST',
  impuesto_bp: 1300,
  precios_incluyen_impuesto: false,
  redondeo_efectivo: true,
  recibo_auto: true,
  zona: ZONA_DEFECTO,
  recibo_pie: '¡Gracias por su compra!',
  recibo_politica: 'Cambios y devoluciones dentro de 14 días con su recibo.',
  descuento_max_cajero: 15,
  stock_minimo_defecto: 2,
};

export const estado = {
  usuario: null,      // cuenta de Firebase Auth
  perfil: null,       // documento usuarios/{uid}
  actor: null,        // { id, nombre } de quien opera (empleado con PIN o el gerente)
  config: { ...CONFIG_DEFECTO },
  productos: [],
  categorias: [],
  empleados: [],
  cajas: [],
  listo: { config: false, productos: false, categorias: false, empleados: false, cajas: false },
  pendientes: 0,      // escrituras aún no confirmadas por el servidor
};

const oyentes = new Map();
/** Suscribe una función a cambios de 'productos' | 'categorias' | 'empleados' | 'cajas' | 'config' | 'pendientes'. */
export function alCambiar(clave, fn) {
  if (!oyentes.has(clave)) oyentes.set(clave, new Set());
  oyentes.get(clave).add(fn);
  return () => oyentes.get(clave)?.delete(fn);
}
function avisar(clave) {
  for (const fn of oyentes.get(clave) || []) {
    try { fn(estado[clave]); } catch (e) { console.error(e); }
  }
}

export function fijarActor(actor) { estado.actor = actor ? { id: actor.id, nombre: actor.nombre } : null; }
function quien() {
  return estado.actor || { id: estado.usuario?.uid || null, nombre: estado.perfil?.nombre || 'Sistema' };
}
export const zona = () => estado.config.zona || ZONA_DEFECTO;
export const tasaBp = () => Number(estado.config.impuesto_bp) || 0;
export const esGerente = () => estado.perfil?.rol === 'gerente';

/** Lleva la cuenta de escrituras pendientes de sincronizar (para el indicador "sin conexión"). */
function seguir(promesa) {
  estado.pendientes += 1; avisar('pendientes');
  const fin = () => { estado.pendientes = Math.max(0, estado.pendientes - 1); avisar('pendientes'); };
  promesa.then(fin, fin);
  return promesa;
}

const col = (nombre) => collection(db, nombre);
const ahora = () => Timestamp.now();
const conId = (d) => ({ id: d.id, ...d.data() });

// ── Sesión e instalación ────────────────────────────────────────────────────

/** ¿La tienda ya fue configurada? (lectura pública) */
export async function tiendaInstalada() {
  const ref = doc(db, 'config', 'instalacion');
  try { return (await getDoc(ref)).exists(); }
  catch (e) {
    try { return (await getDocFromCache(ref)).exists(); } catch { throw e; }
  }
}

/**
 * Observa la sesión. Llama cb({ usuario, perfil }) o cb(null).
 * perfil es null si la cuenta existe pero no tiene acceso a la tienda.
 */
export function observarSesion(cb) {
  return onAuthStateChanged(auth, async (usuario) => {
    if (!usuario) { estado.usuario = null; estado.perfil = null; cb(null); return; }
    let perfil = null;
    try {
      const snap = await getDoc(doc(db, 'usuarios', usuario.uid));
      if (snap.exists()) perfil = conId(snap);
    } catch (e) { console.warn('No se pudo leer el perfil', e); }
    estado.usuario = usuario; estado.perfil = perfil;
    cb({ usuario, perfil });
  });
}

export function traducirErrorAuth(e) {
  const codigo = e?.code || '';
  const mapa = {
    'auth/invalid-credential': 'Correo o contraseña incorrectos.',
    'auth/wrong-password': 'Correo o contraseña incorrectos.',
    'auth/user-not-found': 'Correo o contraseña incorrectos.',
    'auth/invalid-email': 'El correo no es válido.',
    'auth/missing-password': 'Escriba la contraseña.',
    'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
    'auth/email-already-in-use': 'Ya existe una cuenta con ese correo.',
    'auth/too-many-requests': 'Demasiados intentos. Espere unos minutos e intente de nuevo.',
    'auth/network-request-failed': 'Sin conexión a internet. Revise la red e intente de nuevo.',
    'auth/user-disabled': 'Esta cuenta está deshabilitada.',
    'auth/operation-not-allowed': 'Active el acceso con "Correo electrónico/contraseña" en Firebase → Authentication.',
    'auth/configuration-not-found': 'Active Authentication (Correo electrónico/contraseña) en la consola de Firebase.',
    'permission-denied': 'No tiene permiso para realizar esta acción.',
    'unavailable': 'Sin conexión con el servidor. Intente de nuevo.',
  };
  return mapa[codigo] || (e instanceof ErrorPOS ? e.message : `Ocurrió un error (${codigo || e?.message || 'desconocido'}).`);
}

export async function entrar(email, contrasena) {
  await signInWithEmailAndPassword(auth, String(email).trim(), contrasena);
}
export async function salir() {
  detenerCatalogo();
  await signOut(auth);
}
export async function restablecerContrasena(email) {
  await sendPasswordResetEmail(auth, String(email).trim());
}

/** Instalación inicial: crea la cuenta del gerente y los datos base de la tienda. */
export async function instalar({ tienda = {}, nombre, email, contrasena, pin, ejemplos = false }) {
  nombre = String(nombre || '').trim();
  if (!nombre) throw new ErrorPOS('Escriba su nombre.');
  if (!/^\d{4,6}$/.test(String(pin || ''))) throw new ErrorPOS('El PIN debe tener de 4 a 6 dígitos.');
  if (String(contrasena || '').length < 8) throw new ErrorPOS('La contraseña debe tener al menos 8 caracteres.');
  if (await tiendaInstalada()) throw new ErrorPOS('La tienda ya fue configurada. Inicie sesión.');

  let uid;
  try {
    uid = (await createUserWithEmailAndPassword(auth, String(email).trim(), contrasena)).user.uid;
  } catch (e) {
    if (e.code !== 'auth/email-already-in-use') throw e;
    uid = (await signInWithEmailAndPassword(auth, String(email).trim(), contrasena)).user.uid;
  }

  const lote = writeBatch(db);
  const t = ahora();
  lote.set(doc(db, 'config', 'instalacion'), { propietario: uid, fecha: t });
  lote.set(doc(db, 'usuarios', uid), { nombre, email: String(email).trim().toLowerCase(), rol: 'gerente', activo: true, creado: t });
  lote.set(doc(db, 'config', 'tienda'), { ...CONFIG_DEFECTO, ...limpiarConfig(tienda), actualizado: t });
  lote.set(doc(col('empleados')), { nombre, rol: 'gerente', activo: true, ...(await cifrarPin(pin)), creado: t });
  lote.set(doc(col('cajas')), { nombre: 'Caja 1', numero: 1, activa: true, consecutivo: 0, turno_id: null, creado: t });
  CATEGORIAS_BASE.forEach((c, i) => lote.set(doc(db, 'categorias', c.id), { nombre: c.nombre, color: c.color, orden: i, creado: t }));
  await lote.commit();

  estado.usuario = auth.currentUser;
  estado.perfil = { id: uid, nombre, rol: 'gerente', activo: true };
  if (ejemplos) await cargarEjemplos();
  return estado.perfil;
}

export const CATEGORIAS_BASE = [
  { id: 'botas', nombre: 'Botas', color: '#8b5a33' },
  { id: 'sombreros', nombre: 'Sombreros', color: '#b98a2f' },
  { id: 'cinturones', nombre: 'Cinturones y hebillas', color: '#5d4a3a' },
  { id: 'camisas', nombre: 'Camisas', color: '#a14a34' },
  { id: 'pantalones', nombre: 'Pantalones', color: '#3f5f7a' },
  { id: 'accesorios', nombre: 'Accesorios', color: '#2f7f79' },
];

// ── Catálogo en vivo ────────────────────────────────────────────────────────

let bajas = [];
let promesaCatalogo = null;

/** Abre los oyentes en tiempo real del catálogo. Resuelve cuando llegó la primera carga. */
export function iniciarCatalogo() {
  if (promesaCatalogo) return promesaCatalogo;
  const esperas = [];
  const escuchar = (clave, consulta, transformar) => esperas.push(new Promise((ok) => {
    bajas.push(onSnapshot(consulta, (snap) => {
      estado[clave] = transformar(snap);
      estado.listo[clave] = true;
      avisar(clave); ok();
    }, (e) => { console.error(`Error al escuchar ${clave}`, e); ok(); }));
  }));

  escuchar('config', doc(db, 'config', 'tienda'), (s) => ({ ...CONFIG_DEFECTO, ...(s.exists() ? s.data() : {}) }));
  escuchar('categorias', col('categorias'), (s) => s.docs.map(conId).sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99) || a.nombre.localeCompare(b.nombre, 'es')));
  escuchar('productos', col('productos'), (s) => s.docs.map(conId).filter((p) => !p.eliminado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || String(a.detalle || '').localeCompare(String(b.detalle || ''), 'es', { numeric: true })));
  escuchar('empleados', col('empleados'), (s) => s.docs.map(conId).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
  escuchar('cajas', col('cajas'), (s) => s.docs.map(conId).sort((a, b) => (a.numero || 0) - (b.numero || 0)));
  promesaCatalogo = Promise.all(esperas);
  return promesaCatalogo;
}

export function detenerCatalogo() {
  bajas.forEach((b) => b());
  bajas = []; promesaCatalogo = null;
  for (const k of Object.keys(estado.listo)) estado.listo[k] = false;
}

export const productoPorId = (id) => estado.productos.find((p) => p.id === id) || null;
export const categoriaPorId = (id) => estado.categorias.find((c) => c.id === id) || null;
export const nombreCategoria = (id) => categoriaPorId(id)?.nombre || 'Sin categoría';

/** Busca por código de barras o SKU (lo que lee el escáner). */
export function buscarPorCodigo(codigo) {
  const c = String(codigo || '').trim().toLowerCase();
  if (!c) return null;
  return estado.productos.find((p) => String(p.codigo || '').toLowerCase() === c)
    || estado.productos.find((p) => String(p.sku || '').toLowerCase() === c) || null;
}

// ── Actividad (movimiento en vivo) ──────────────────────────────────────────

function anotarActividad(lote, { tipo, mensaje, monto = null, ref = null, caja = null }) {
  lote.set(doc(col('actividad')), { fecha: ahora(), tipo, mensaje, monto, ref, caja, quien: quien().nombre });
}

export function observarActividad(cuantos, cb) {
  return onSnapshot(query(col('actividad'), orderBy('fecha', 'desc'), limit(Math.min(cuantos, 500))), (s) => cb(s.docs.map(conId)), (e) => console.error(e));
}

// ── Configuración ───────────────────────────────────────────────────────────

function limpiarConfig(c) {
  const s = {};
  const texto = ['nombre', 'giro', 'direccion', 'ciudad', 'telefono', 'num_fiscal', 'impuesto_nombre', 'recibo_pie', 'recibo_politica', 'zona'];
  for (const k of texto) if (c[k] != null) s[k] = String(c[k]).trim().slice(0, 300);
  if (c.impuesto_bp != null) s.impuesto_bp = Math.min(5000, Math.max(0, Math.round(Number(c.impuesto_bp) || 0)));
  if (c.descuento_max_cajero != null) s.descuento_max_cajero = Math.min(100, Math.max(0, Number(c.descuento_max_cajero) || 0));
  if (c.stock_minimo_defecto != null) s.stock_minimo_defecto = Math.max(0, Math.round(Number(c.stock_minimo_defecto) || 0));
  for (const k of ['precios_incluyen_impuesto', 'redondeo_efectivo', 'recibo_auto']) if (c[k] != null) s[k] = !!c[k];
  return s;
}

export async function guardarConfig(cambios) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'config', 'tienda'), { ...limpiarConfig(cambios), actualizado: ahora() }, { merge: true });
  anotarActividad(lote, { tipo: 'config', mensaje: 'Actualizó los ajustes de la tienda' });
  await seguir(lote.commit());
}

// ── Empleados (PIN de caja) ─────────────────────────────────────────────────

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function derivarPin(pin, salHex) {
  const sal = new Uint8Array(salHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const llave = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 60000 }, llave, 256));
}
async function cifrarPin(pin) {
  const pin_sal = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { pin_sal, pin_hash: await derivarPin(pin, pin_sal) };
}
export async function verificarPin(empleado, pin) {
  if (!empleado?.pin_hash || !empleado.pin_sal) return false;
  return (await derivarPin(pin, empleado.pin_sal)) === empleado.pin_hash;
}

export async function guardarEmpleado(id, { nombre, rol, pin, activo = true }) {
  nombre = String(nombre || '').trim();
  if (!nombre) throw new ErrorPOS('Escriba el nombre del empleado.');
  if (!['gerente', 'cajero'].includes(rol)) throw new ErrorPOS('Elija un puesto.');
  if (!id && !pin) throw new ErrorPOS('Asigne un PIN de 4 a 6 dígitos.');
  if (pin && !/^\d{4,6}$/.test(String(pin))) throw new ErrorPOS('El PIN debe tener de 4 a 6 dígitos.');
  if (id && (!activo || rol !== 'gerente')) {
    const otros = estado.empleados.filter((e) => e.id !== id && e.activo && e.rol === 'gerente');
    const actual = estado.empleados.find((e) => e.id === id);
    if (actual?.rol === 'gerente' && actual.activo && !otros.length) throw new ErrorPOS('Debe quedar al menos un gerente activo con PIN.');
  }
  const datos = { nombre, rol, activo: !!activo, actualizado: ahora(), ...(pin ? await cifrarPin(pin) : {}) };
  const lote = writeBatch(db);
  if (id) lote.update(doc(db, 'empleados', id), datos);
  else lote.set(doc(col('empleados')), { ...datos, creado: ahora() });
  anotarActividad(lote, { tipo: 'config', mensaje: `${id ? 'Actualizó' : 'Agregó'} al empleado ${nombre}` });
  await seguir(lote.commit());
}

// ── Cuentas de acceso (Firebase Auth) ───────────────────────────────────────

export async function listarCuentas() {
  return (await getDocs(col('usuarios'))).docs.map(conId).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Crea una cuenta de acceso: rol 'gerente' (Backoffice/App) o 'caja' (dispositivo de caja). */
export async function crearCuenta({ nombre, email, contrasena, rol }) {
  nombre = String(nombre || '').trim();
  email = String(email || '').trim().toLowerCase();
  if (!nombre) throw new ErrorPOS('Escriba un nombre para la cuenta.');
  if (!['gerente', 'caja'].includes(rol)) throw new ErrorPOS('Elija el tipo de cuenta.');
  if (String(contrasena || '').length < 8) throw new ErrorPOS('La contraseña debe tener al menos 8 caracteres.');
  const uid = await crearCuentaAuth(email, contrasena);
  const lote = writeBatch(db);
  lote.set(doc(db, 'usuarios', uid), { nombre, email, rol, activo: true, creado: ahora() });
  anotarActividad(lote, { tipo: 'config', mensaje: `Creó la cuenta de acceso "${nombre}" (${rol === 'gerente' ? 'gerente' : 'caja'})` });
  await lote.commit();
  return uid;
}

export async function actualizarCuenta(uid, { nombre, rol, activo }) {
  const cambios = {};
  if (nombre != null) cambios.nombre = String(nombre).trim();
  if (rol != null) cambios.rol = rol;
  if (activo != null) cambios.activo = !!activo;
  if (uid === estado.usuario?.uid && (cambios.activo === false || (cambios.rol && cambios.rol !== 'gerente'))) {
    throw new ErrorPOS('No puede quitarse el acceso a usted mismo.');
  }
  const actual = (await getDoc(doc(db, 'usuarios', uid))).data();
  await updateDoc(doc(db, 'usuarios', uid), { rol: actual.rol, activo: actual.activo, ...cambios, actualizado: ahora() });
}

// ── Categorías ──────────────────────────────────────────────────────────────

export async function guardarCategoria(id, { nombre, color }) {
  nombre = String(nombre || '').trim();
  if (!nombre) throw new ErrorPOS('Escriba el nombre de la categoría.');
  if (estado.categorias.some((c) => c.id !== id && normalizar(c.nombre) === normalizar(nombre))) throw new ErrorPOS('Ya existe una categoría con ese nombre.');
  const datos = { nombre, color: /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#8b5a33', actualizado: ahora() };
  if (id) await seguir(updateDoc(doc(db, 'categorias', id), datos));
  else await seguir(setDoc(doc(col('categorias')), { ...datos, orden: estado.categorias.length, creado: ahora() }));
}

export async function eliminarCategoria(id) {
  const lote = writeBatch(db);
  lote.delete(doc(db, 'categorias', id));
  estado.productos.filter((p) => p.categoria_id === id).slice(0, 450)
    .forEach((p) => lote.update(doc(db, 'productos', p.id), { categoria_id: '', actualizado: ahora() }));
  await seguir(lote.commit());
}

// ── Productos ───────────────────────────────────────────────────────────────

/** Siguiente SKU interno disponible: RS-00001, RS-00002… */
export function siguienteSku(extra = 0) {
  let max = 0;
  for (const p of estado.productos) {
    const m = /^RS-(\d+)$/.exec(p.sku || '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `RS-${String(max + 1 + extra).padStart(5, '0')}`;
}

function validarProducto(id, d) {
  const nombre = String(d.nombre || '').trim();
  if (!nombre) throw new ErrorPOS('Escriba el nombre del producto.');
  const precio = Math.round(Number(d.precio));
  const costo = Math.round(Number(d.costo) || 0);
  if (!Number.isFinite(precio) || precio < 0) throw new ErrorPOS('Escriba un precio válido.');
  if (costo < 0) throw new ErrorPOS('El costo no puede ser negativo.');
  const codigo = String(d.codigo || '').trim();
  const sku = String(d.sku || '').trim() || siguienteSku();
  if (codigo) {
    const otro = estado.productos.find((p) => p.id !== id && String(p.codigo || '').toLowerCase() === codigo.toLowerCase());
    if (otro) throw new ErrorPOS(`El código de barras ya lo usa "${otro.nombre}".`);
  }
  const otroSku = estado.productos.find((p) => p.id !== id && String(p.sku || '').toLowerCase() === sku.toLowerCase());
  if (otroSku) throw new ErrorPOS(`El SKU ${sku} ya lo usa "${otroSku.nombre}".`);
  return {
    nombre: nombre.slice(0, 120),
    detalle: String(d.detalle || '').trim().slice(0, 80),
    sku, codigo,
    categoria_id: d.categoria_id || '',
    precio, costo,
    gravable: d.gravable !== false,
    incluye_impuesto: !!d.incluye_impuesto,
    controla_stock: d.controla_stock !== false,
    stock_minimo: Math.max(0, Math.round(Number(d.stock_minimo) || 0)),
    activo: d.activo !== false,
  };
}

const etiquetaProducto = (p) => p.detalle ? `${p.nombre} (${p.detalle})` : p.nombre;

/** Crea (id = null) o actualiza un producto. En el alta acepta d.stock como existencia inicial. */
export async function guardarProducto(id, d) {
  const datos = validarProducto(id, d);
  const lote = writeBatch(db);
  const t = ahora();
  let ref;
  if (id) {
    ref = doc(db, 'productos', id);
    const antes = productoPorId(id);
    lote.update(ref, { ...datos, actualizado: t });
    const cambios = [];
    if (antes && antes.precio !== datos.precio) cambios.push(`precio ${dinero(antes.precio)} → ${dinero(datos.precio)}`);
    if (antes && (antes.costo || 0) !== datos.costo) cambios.push('costo');
    anotarActividad(lote, { tipo: 'producto', mensaje: `Editó ${etiquetaProducto(datos)}${cambios.length ? ': ' + cambios.join(', ') : ''}`, ref: id });
  } else {
    ref = doc(col('productos'));
    const stock = datos.controla_stock ? Math.max(0, Math.round(Number(d.stock) || 0)) : 0;
    lote.set(ref, { ...datos, stock, foto_v: 0, eliminado: false, creado: t, actualizado: t });
    if (stock > 0) {
      lote.set(doc(col('movimientos_stock')), {
        producto_id: ref.id, producto_nombre: etiquetaProducto(datos), tipo: 'inicial', cantidad: stock,
        nota: 'Existencia inicial', fecha: t, quien: quien().nombre, ref: null,
      });
    }
    anotarActividad(lote, { tipo: 'producto', mensaje: `Registró el producto ${etiquetaProducto(datos)} a ${dinero(datos.precio)}`, ref: ref.id });
  }
  const promesa = seguir(lote.commit());
  if (navigator.onLine) await promesa; else promesa.catch((e) => console.error(e));
  return ref.id;
}

/** Baja lógica: el producto desaparece del catálogo pero se conserva el historial de ventas. */
export async function eliminarProducto(id) {
  const p = productoPorId(id);
  const lote = writeBatch(db);
  lote.update(doc(db, 'productos', id), { eliminado: true, activo: false, codigo: '', sku_anterior: p?.sku || '', sku: '', actualizado: ahora() });
  anotarActividad(lote, { tipo: 'producto', mensaje: `Eliminó el producto ${p ? etiquetaProducto(p) : id}`, ref: id });
  const promesa = seguir(lote.commit());
  if (navigator.onLine) await promesa; else promesa.catch((e) => console.error(e));
}

/**
 * Movimiento manual de existencias.
 * tipo: 'entrada' (compra/recepción) · 'salida' (merma, uso interno) · 'conteo' (fija la existencia contada)
 */
export async function ajustarStock(id, { tipo, cantidad, nota = '', costo = null }) {
  const p = productoPorId(id);
  if (!p) throw new ErrorPOS('El producto ya no existe.');
  const n = Math.round(Number(cantidad));
  if (!Number.isFinite(n) || n < 0 || (tipo !== 'conteo' && n === 0)) throw new ErrorPOS('Escriba una cantidad válida.');
  const lote = writeBatch(db);
  const t = ahora();
  let delta;
  const cambios = { actualizado: t };
  if (tipo === 'entrada') { delta = n; cambios.stock = increment(n); }
  else if (tipo === 'salida') { delta = -n; cambios.stock = increment(-n); }
  else if (tipo === 'conteo') { delta = n - (p.stock || 0); cambios.stock = n; }
  else throw new ErrorPOS('Tipo de movimiento no válido.');
  if (!p.controla_stock) cambios.controla_stock = true;
  if (tipo === 'entrada' && costo != null && costo >= 0 && costo !== p.costo) cambios.costo = Math.round(costo);
  lote.update(doc(db, 'productos', id), cambios);
  lote.set(doc(col('movimientos_stock')), {
    producto_id: id, producto_nombre: etiquetaProducto(p), tipo, cantidad: delta,
    nota: String(nota).trim().slice(0, 200), fecha: t, quien: quien().nombre, ref: null,
  });
  const verbo = tipo === 'entrada' ? `Entrada de ${n}` : tipo === 'salida' ? `Salida de ${n}` : `Conteo: ${n} en existencia (${delta >= 0 ? '+' : ''}${delta})`;
  anotarActividad(lote, { tipo: 'stock', mensaje: `${verbo} · ${etiquetaProducto(p)}`, ref: id });
  const promesa = seguir(lote.commit());
  if (navigator.onLine) await promesa; else promesa.catch((e) => console.error(e));
}

export async function consultarMovimientos({ productoId = null, cuantos = 100 } = {}) {
  const filtros = productoId ? [where('producto_id', '==', productoId)] : [];
  const s = await getDocs(query(col('movimientos_stock'), ...filtros, orderBy('fecha', 'desc'), limit(Math.min(cuantos, 2000))));
  return s.docs.map(conId);
}

/** Alta masiva desde CSV. filas: [{ nombre, detalle, categoria, precio, costo, stock, codigo, incluye_impuesto }] */
export async function importarProductos(filas) {
  const t = ahora();
  let creados = 0;
  const cats = new Map(estado.categorias.map((c) => [normalizar(c.nombre), c.id]));
  const codigos = new Set(estado.productos.map((p) => String(p.codigo || '').toLowerCase()).filter(Boolean));
  const claves = new Set(estado.productos.map((p) => String(p.sku || '').toLowerCase()).filter(Boolean));
  let automaticas = 0;
  let lote = writeBatch(db); let ops = 0;
  const vaciar = async () => { if (ops) { await seguir(lote.commit()); lote = writeBatch(db); ops = 0; } };
  for (const f of filas) {
    const nombre = String(f.nombre || '').trim();
    if (!nombre || !Number.isFinite(f.precio) || f.precio < 0) continue;
    let categoria_id = '';
    const nc = normalizar(f.categoria);
    if (nc) {
      if (!cats.has(nc)) {
        const ref = doc(col('categorias'));
        lote.set(ref, { nombre: String(f.categoria).trim(), color: '#8b5a33', orden: cats.size, creado: t }); ops++;
        cats.set(nc, ref.id);
      }
      categoria_id = cats.get(nc);
    }
    let codigo = String(f.codigo || '').trim();
    if (codigo && codigos.has(codigo.toLowerCase())) codigo = '';
    if (codigo) codigos.add(codigo.toLowerCase());
    // Sin dato de existencias el producto entra sin control de inventario (se activa solo al hacer un conteo o entrada).
    const conStock = f.stock != null && f.stock !== '';
    const stock = conStock ? Math.max(0, Math.round(Number(f.stock) || 0)) : 0;
    // Conserva la clave que ya usa la tienda; si falta o está repetida se asigna una nueva.
    let sku = String(f.sku || '').trim().slice(0, 40);
    if (!sku || claves.has(sku.toLowerCase())) sku = siguienteSku(automaticas++);
    claves.add(sku.toLowerCase());
    const ref = doc(col('productos'));
    lote.set(ref, {
      nombre: nombre.slice(0, 120), detalle: String(f.detalle || '').trim().slice(0, 80), sku, codigo, categoria_id,
      precio: Math.round(f.precio), costo: Math.max(0, Math.round(f.costo || 0)), gravable: true,
      incluye_impuesto: f.incluye_impuesto != null ? !!f.incluye_impuesto : !!estado.config.precios_incluyen_impuesto,
      controla_stock: conStock, stock, stock_minimo: estado.config.stock_minimo_defecto || 0, activo: true, foto_v: 0, eliminado: false, creado: t, actualizado: t,
    }); ops++;
    if (stock > 0) {
      lote.set(doc(col('movimientos_stock')), { producto_id: ref.id, producto_nombre: nombre, tipo: 'inicial', cantidad: stock, nota: 'Importación', fecha: t, quien: quien().nombre, ref: null }); ops++;
    }
    creados++;
    if (ops >= 400) await vaciar();
  }
  if (creados) { anotarActividad(lote, { tipo: 'producto', mensaje: `Importó ${creados} productos` }); ops++; }
  await vaciar();
  return creados;
}

// ── Fotos de producto (miniaturas guardadas en Firestore) ──────────────────

const cacheFotos = new Map();

export async function guardarFoto(productoId, dataUrl) {
  if (!/^data:image\/(jpeg|webp|png);base64,/.test(dataUrl) || dataUrl.length > 400000) throw new ErrorPOS('La imagen no es válida o es demasiado grande.');
  const v = Date.now();
  const lote = writeBatch(db);
  lote.set(doc(db, 'fotos', productoId), { data: dataUrl, v });
  lote.update(doc(db, 'productos', productoId), { foto_v: v, actualizado: ahora() });
  cacheFotos.set(productoId, { v, data: dataUrl });
  await seguir(lote.commit());
}

export async function quitarFoto(productoId) {
  const lote = writeBatch(db);
  lote.delete(doc(db, 'fotos', productoId));
  lote.update(doc(db, 'productos', productoId), { foto_v: 0, actualizado: ahora() });
  cacheFotos.delete(productoId);
  await seguir(lote.commit());
}

/** Devuelve el data URL de la foto (o null). Usa la caché local antes de ir al servidor. */
export async function obtenerFoto(productoId, v) {
  if (!v) return null;
  const c = cacheFotos.get(productoId);
  if (c && c.v === v) return c.data;
  const ref = doc(db, 'fotos', productoId);
  let d = null;
  try { const s = await getDocFromCache(ref); if (s.exists() && s.data().v === v) d = s.data(); } catch { /* no está en caché */ }
  if (!d) { try { const s = await getDoc(ref); if (s.exists()) d = s.data(); } catch { return null; } }
  if (!d) return null;
  cacheFotos.set(productoId, { v: d.v, data: d.data });
  return d.data;
}

// ── Cajas y turnos ──────────────────────────────────────────────────────────

export async function guardarCaja(id, { nombre, activa = true }) {
  nombre = String(nombre || '').trim();
  if (!nombre) throw new ErrorPOS('Escriba el nombre de la caja.');
  if (id) {
    const caja = estado.cajas.find((c) => c.id === id);
    if (caja?.turno_id && !activa) throw new ErrorPOS('Cierre el turno de la caja antes de desactivarla.');
    await seguir(updateDoc(doc(db, 'cajas', id), { nombre, activa: !!activa, actualizado: ahora() }));
  } else {
    const numero = estado.cajas.reduce((m, c) => Math.max(m, c.numero || 0), 0) + 1;
    await seguir(setDoc(doc(col('cajas')), { nombre, numero, activa: true, consecutivo: 0, turno_id: null, creado: ahora() }));
  }
}

export async function abrirTurno({ caja, fondo, empleado }) {
  if (!caja) throw new ErrorPOS('Elija una caja.');
  const actual = estado.cajas.find((c) => c.id === caja.id);
  if (actual?.turno_id) throw new ErrorPOS('Esta caja ya tiene un turno abierto.');
  const f = Math.round(Number(fondo));
  if (!Number.isFinite(f) || f < 0) throw new ErrorPOS('Escriba el fondo inicial.');
  const lote = writeBatch(db);
  const ref = doc(col('turnos'));
  const t = ahora();
  lote.set(ref, {
    caja_id: caja.id, caja_nombre: caja.nombre, estado: 'abierto', abierto: t, dia: diaLocal(t.toDate(), zona()),
    abierto_por: { id: empleado.id, nombre: empleado.nombre }, fondo_inicial: f, movimientos: [],
  });
  lote.update(doc(db, 'cajas', caja.id), { turno_id: ref.id, actualizado: t });
  anotarActividad(lote, { tipo: 'turno', mensaje: `Abrió ${caja.nombre} con fondo de ${dinero(f)}`, monto: f, caja: caja.nombre, ref: ref.id });
  seguir(lote.commit()).catch((e) => console.error('No se pudo abrir el turno', e));
  return ref.id;
}

export async function movimientoEfectivo(turno, { tipo, monto, motivo }) {
  const m = Math.round(Number(monto));
  if (!['entrada', 'salida'].includes(tipo)) throw new ErrorPOS('Tipo de movimiento no válido.');
  if (!Number.isFinite(m) || m <= 0) throw new ErrorPOS('Escriba un monto válido.');
  if (!String(motivo || '').trim()) throw new ErrorPOS('Escriba el motivo.');
  const lote = writeBatch(db);
  lote.update(doc(db, 'turnos', turno.id), {
    movimientos: arrayUnion({ tipo, monto: m, motivo: String(motivo).trim().slice(0, 120), fecha: Date.now(), quien: quien().nombre }),
  });
  anotarActividad(lote, { tipo: 'efectivo', mensaje: `${tipo === 'entrada' ? 'Entrada' : 'Salida'} de efectivo en ${turno.caja_nombre}: ${String(motivo).trim()}`, monto: tipo === 'entrada' ? m : -m, caja: turno.caja_nombre, ref: turno.id });
  seguir(lote.commit()).catch((e) => console.error(e));
}

/** Cierra el turno (corte de caja). ventas: las ventas del turno; contado: efectivo contado en centavos. */
export async function cerrarTurno(turno, { contado, notas = '', ventas, desglose = null }) {
  const c = Math.round(Number(contado));
  if (!Number.isFinite(c) || c < 0) throw new ErrorPOS('Escriba el efectivo contado.');
  const r = resumirTurno(turno, ventas);
  const diferencia = c - r.efectivo_esperado;
  const lote = writeBatch(db);
  const t = ahora();
  const cierre = {
    estado: 'cerrado', cerrado: t, cerrado_por: quien(), efectivo_contado: c, efectivo_esperado: r.efectivo_esperado, diferencia,
    notas: String(notas).trim().slice(0, 300), desglose,
    resumen: { total: r.total, transacciones: r.transacciones, devoluciones: r.devoluciones, por_metodo: r.por_metodo, entradas: r.entradas, salidas: r.salidas, redondeo: r.redondeo },
  };
  lote.update(doc(db, 'turnos', turno.id), cierre);
  lote.update(doc(db, 'cajas', turno.caja_id), { turno_id: null, actualizado: t });
  const dif = diferencia === 0 ? 'sin diferencia' : `${diferencia > 0 ? 'sobrante' : 'faltante'} de ${dinero(Math.abs(diferencia))}`;
  anotarActividad(lote, { tipo: 'turno', mensaje: `Cerró ${turno.caja_nombre}: ventas ${dinero(r.total)}, ${dif}`, monto: r.total, caja: turno.caja_nombre, ref: turno.id });
  seguir(lote.commit()).catch((e) => console.error('No se pudo cerrar el turno', e));
  return { ...turno, ...cierre };
}

export function observarTurno(id, cb) {
  return onSnapshot(doc(db, 'turnos', id), (s) => cb(s.exists() ? conId(s) : null), (e) => console.error(e));
}
export function observarVentasTurno(turnoId, cb) {
  return onSnapshot(query(col('ventas'), where('turno_id', '==', turnoId)), (s) => cb(ordenarPorFecha(s.docs.map(conId))), (e) => console.error(e));
}
export async function ventasDeTurno(turnoId) {
  return ordenarPorFecha((await getDocs(query(col('ventas'), where('turno_id', '==', turnoId)))).docs.map(conId));
}
export async function obtenerTurno(id) {
  const s = await getDoc(doc(db, 'turnos', id));
  return s.exists() ? conId(s) : null;
}
export async function listarTurnos(cuantos = 60) {
  return (await getDocs(query(col('turnos'), orderBy('abierto', 'desc'), limit(Math.min(cuantos, 500))))).docs.map(conId);
}
const ms = (v) => (v?.toMillis ? v.toMillis() : 0);
const ordenarPorFecha = (lista) => lista.sort((a, b) => ms(b.fecha) - ms(a.fecha));

// ── Ventas ──────────────────────────────────────────────────────────────────

/**
 * Registra una venta.
 * lineas: [{ producto_id | null, nombre, detalle?, cantidad, precio, descuento?, gravable?, incluye_impuesto? }]
 * pagos:  [{ metodo, monto }]  (monto = lo que entrega el cliente con ese método)
 * Devuelve { venta, sincronizada } — la venta queda guardada localmente de inmediato y
 * `sincronizada` se resuelve cuando el servidor la confirma (funciona sin conexión).
 */
export function crearVenta({ lineas, descuentoGlobal = null, pagos, turno, caja, empleado, nota = '', fecha = null }) {
  if (!lineas?.length) throw new ErrorPOS('El ticket está vacío.');
  if (!turno || !caja) throw new ErrorPOS('No hay un turno de caja abierto.');
  const cfg = estado.config;
  const preparadas = lineas.map((l) => {
    const p = l.producto_id ? productoPorId(l.producto_id) : null;
    const cantidad = Math.round(Number(l.cantidad));
    if (!Number.isFinite(cantidad) || cantidad <= 0) throw new ErrorPOS('Hay una cantidad no válida en el ticket.');
    return {
      producto_id: p?.id || null,
      nombre: String(l.nombre || p?.nombre || 'Artículo').slice(0, 120),
      detalle: l.detalle ?? p?.detalle ?? '',
      sku: p?.sku || '',
      categoria_id: p?.categoria_id || '',
      cantidad,
      precio: Math.max(0, Math.round(Number(l.precio ?? p?.precio ?? 0))),
      costo: p?.costo || 0,
      descuento: Math.max(0, Math.round(Number(l.descuento) || 0)),
      gravable: l.gravable ?? p?.gravable ?? true,
      incluye_impuesto: l.incluye_impuesto ?? p?.incluye_impuesto ?? false,
      _controla: !!p?.controla_stock,
    };
  });
  const ticket = calcularTicket(preparadas, { tasaBp: tasaBp(), descuentoGlobal });
  const pago = resolverPagos(ticket.total, pagos, { redondeoEfectivo: cfg.redondeo_efectivo !== false });
  if (pago.falta > 0) throw new ErrorPOS(`Faltan ${dinero(pago.falta)} por cobrar.`);
  if (pago.sobraTarjeta) throw new ErrorPOS('El pago con tarjeta no puede ser mayor al total.');
  if (ticket.total > 0 && !pago.pagos.length) throw new ErrorPOS('Registre la forma de pago.');

  const cajaActual = estado.cajas.find((c) => c.id === caja.id) || caja;
  const consecutivo = (cajaActual.consecutivo || 0) + 1;
  cajaActual.consecutivo = consecutivo; // evita folios repetidos si se cobra dos veces muy rápido
  const t = fecha ? Timestamp.fromDate(fecha) : ahora();
  const ref = doc(col('ventas'));
  const venta = {
    tipo: 'venta',
    folio: `V${cajaActual.numero || 1}-${String(consecutivo).padStart(5, '0')}`,
    fecha: t, dia: diaLocal(t.toDate(), zona()), hora: horaLocal(t.toDate(), zona()),
    caja_id: caja.id, caja_nombre: caja.nombre, turno_id: turno.id,
    empleado_id: empleado.id, empleado_nombre: empleado.nombre, cuenta_uid: estado.usuario?.uid || null,
    items: ticket.lineas.map(({ _controla, bruto, ...l }) => l),
    subtotal: ticket.subtotal, descuento: ticket.descuento, impuesto: ticket.impuesto, total: ticket.total,
    impuesto_nombre: cfg.impuesto_nombre, impuesto_bp: tasaBp(),
    redondeo: pago.redondeo, total_cobrado: pago.aCobrar, costo_total: ticket.costo, articulos: ticket.articulos,
    pagos: pago.pagos, cambio: pago.cambio,
    estado: 'completada', devuelto: {}, total_devuelto: 0, nota: String(nota).trim().slice(0, 200),
  };

  const lote = writeBatch(db);
  lote.set(ref, venta);
  for (const l of preparadas) {
    if (!l.producto_id || !l._controla) continue;
    lote.update(doc(db, 'productos', l.producto_id), { stock: increment(-l.cantidad), actualizado: t });
    lote.set(doc(col('movimientos_stock')), {
      producto_id: l.producto_id, producto_nombre: l.detalle ? `${l.nombre} (${l.detalle})` : l.nombre, tipo: 'venta',
      cantidad: -l.cantidad, nota: venta.folio, fecha: t, quien: empleado.nombre, ref: ref.id,
    });
  }
  lote.update(doc(db, 'cajas', caja.id), { consecutivo: increment(1), actualizado: t });
  const formas = [...new Set(pago.pagos.map((p) => METODOS[p.metodo] || p.metodo))].join(' + ');
  lote.set(doc(col('actividad')), {
    fecha: t, tipo: 'venta', mensaje: `Venta ${venta.folio} · ${ticket.articulos} artículo${ticket.articulos === 1 ? '' : 's'} · ${formas}`,
    monto: ticket.total, ref: ref.id, caja: caja.nombre, quien: empleado.nombre,
  });
  const sincronizada = seguir(lote.commit());
  return { venta: { id: ref.id, ...venta }, sincronizada };
}

/** Cantidad que todavía se puede devolver de cada renglón de una venta. */
export function disponibleParaDevolver(venta) {
  return venta.items.map((it, i) => Math.max(0, it.cantidad - (venta.devuelto?.[i] || 0)));
}

/**
 * Registra una devolución (parcial o total) de una venta.
 * renglones: [{ indice, cantidad }]
 * metodo: forma en que se regresa el dinero · reingresar: regresar la mercancía al inventario
 * turno/caja: caja de donde sale el efectivo (opcional desde el Backoffice)
 */
export function devolverVenta(venta, { renglones, metodo = 'efectivo', reingresar = true, motivo = '', turno = null, caja = null, autorizo = null }) {
  if (venta.tipo !== 'venta') throw new ErrorPOS('Solo se pueden devolver ventas.');
  const disponibles = disponibleParaDevolver(venta);
  const elegidos = (renglones || []).filter((r) => r.cantidad > 0);
  if (!elegidos.length) throw new ErrorPOS('Elija al menos un artículo para devolver.');
  const cfg = estado.config;
  const t = ahora();
  const items = [];
  const devuelto = { ...(venta.devuelto || {}) };
  for (const r of elegidos) {
    const it = venta.items[r.indice];
    const q = Math.round(Number(r.cantidad));
    if (!it || q > disponibles[r.indice]) throw new ErrorPOS(`No se puede devolver esa cantidad de "${it?.nombre || 'artículo'}".`);
    const parte = (campo) => -Math.round(((it[campo] || 0) * q) / it.cantidad);
    items.push({
      producto_id: it.producto_id || null, nombre: it.nombre, detalle: it.detalle || '', sku: it.sku || '', categoria_id: it.categoria_id || '',
      cantidad: -q, precio: it.precio, costo: it.costo || 0, descuento: parte('descuento'), gravable: it.gravable, incluye_impuesto: it.incluye_impuesto,
      neto: parte('neto'), impuesto: parte('impuesto'), total: parte('total'), costo_total: reingresar ? -Math.round((it.costo || 0) * q) : 0,
      indice_origen: r.indice,
    });
    devuelto[r.indice] = (devuelto[r.indice] || 0) + q;
  }
  const suma = (campo) => items.reduce((s, it) => s + it[campo], 0);
  const total = suma('total');
  const redondeo = metodo === 'efectivo' && cfg.redondeo_efectivo !== false ? redondearEfectivo(total) - total : 0;
  const completa = venta.items.every((it, i) => (devuelto[i] || 0) >= it.cantidad);

  const cajaActual = caja ? estado.cajas.find((c) => c.id === caja.id) || caja : null;
  let folio;
  if (cajaActual) {
    const consecutivo = (cajaActual.consecutivo || 0) + 1;
    cajaActual.consecutivo = consecutivo;
    folio = `D${cajaActual.numero || 1}-${String(consecutivo).padStart(5, '0')}`;
  } else folio = `D-${Date.now().toString(36).toUpperCase().slice(-6)}`;

  const actor = quien();
  const ref = doc(col('ventas'));
  const devolucion = {
    tipo: 'devolucion', folio, fecha: t, dia: diaLocal(t.toDate(), zona()), hora: horaLocal(t.toDate(), zona()),
    caja_id: caja?.id || null, caja_nombre: caja?.nombre || 'Backoffice', turno_id: turno?.id || null,
    empleado_id: actor.id, empleado_nombre: actor.nombre, cuenta_uid: estado.usuario?.uid || null,
    items, subtotal: suma('neto'), descuento: 0, impuesto: suma('impuesto'), total,
    impuesto_nombre: venta.impuesto_nombre || cfg.impuesto_nombre, impuesto_bp: venta.impuesto_bp ?? tasaBp(),
    redondeo, total_cobrado: total + redondeo, costo_total: suma('costo_total'), articulos: suma('cantidad'),
    pagos: [{ metodo, monto: total + redondeo }], cambio: 0,
    estado: 'completada', venta_origen_id: venta.id, venta_origen_folio: venta.folio,
    motivo: String(motivo).trim().slice(0, 200), reingreso: !!reingresar, autorizo: autorizo ? { id: autorizo.id, nombre: autorizo.nombre } : null,
  };

  const lote = writeBatch(db);
  lote.set(ref, devolucion);
  lote.update(doc(db, 'ventas', venta.id), {
    devuelto, total_devuelto: (venta.total_devuelto || 0) - total, estado: completa ? 'devuelta' : 'devuelta_parcial', actualizado: t,
  });
  if (reingresar) {
    for (const it of items) {
      const p = it.producto_id ? productoPorId(it.producto_id) : null;
      if (!p || !p.controla_stock) continue;
      lote.update(doc(db, 'productos', p.id), { stock: increment(-it.cantidad), actualizado: t });
      lote.set(doc(col('movimientos_stock')), {
        producto_id: p.id, producto_nombre: it.detalle ? `${it.nombre} (${it.detalle})` : it.nombre, tipo: 'devolucion',
        cantidad: -it.cantidad, nota: `${folio} de ${venta.folio}`, fecha: t, quien: actor.nombre, ref: ref.id,
      });
    }
  }
  if (cajaActual) lote.update(doc(db, 'cajas', cajaActual.id), { consecutivo: increment(1), actualizado: t });
  lote.set(doc(col('actividad')), {
    fecha: t, tipo: 'devolucion', mensaje: `Devolución ${folio} de la venta ${venta.folio} · ${METODOS[metodo] || metodo}`,
    monto: total, ref: ref.id, caja: caja?.nombre || null, quien: actor.nombre,
  });
  const sincronizada = seguir(lote.commit());
  return { devolucion: { id: ref.id, ...devolucion }, sincronizada };
}

/** Ventas y devoluciones entre dos días locales (inclusive). */
export async function consultarVentas({ desde, hasta, cuantos = 5000, pagina = 2000 }) {
  const ini = Timestamp.fromDate(inicioDeDia(desde, zona()));
  const fin = Timestamp.fromDate(inicioDeDia(sumarDias(hasta, 1), zona()));
  // Firestore no acepta pedir más de 10,000 documentos de una vez: se lee por páginas.
  const base = [col('ventas'), where('fecha', '>=', ini), where('fecha', '<', fin), orderBy('fecha', 'desc')];
  const docs = []; let ultimo = null;
  while (docs.length < cuantos) {
    const tramo = Math.max(1, Math.min(pagina, 2000, cuantos - docs.length));
    const s = await getDocs(query(...base, ...(ultimo ? [startAfter(ultimo)] : []), limit(tramo)));
    docs.push(...s.docs);
    if (s.docs.length < tramo) break;
    ultimo = s.docs[s.docs.length - 1];
  }
  return docs.map(conId);
}

/** Escucha en vivo las ventas desde el inicio de un día local. */
export function observarVentasDelDia(dia, cb) {
  const ini = Timestamp.fromDate(inicioDeDia(dia, zona()));
  return onSnapshot(query(col('ventas'), where('fecha', '>=', ini), orderBy('fecha', 'desc')), (s) => cb(s.docs.map(conId)), (e) => console.error(e));
}

export async function obtenerVenta(id) {
  const s = await getDoc(doc(db, 'ventas', id));
  return s.exists() ? conId(s) : null;
}

export async function buscarVentaPorFolio(folio) {
  const f = String(folio || '').trim().toUpperCase();
  if (!f) return null;
  const s = await getDocs(query(col('ventas'), where('folio', '==', f), limit(1)));
  return s.empty ? null : conId(s.docs[0]);
}

// ── Respaldo ────────────────────────────────────────────────────────────────

/** Descarga todas las colecciones como un objeto (para respaldo en JSON). */
export async function exportarTodo() {
  const salida = { generado: new Date().toISOString(), tienda: estado.config.nombre };
  for (const nombre of ['config', 'categorias', 'productos', 'empleados', 'cajas', 'turnos', 'ventas', 'movimientos_stock']) {
    const s = await getDocs(col(nombre));
    salida[nombre] = s.docs.map((d) => {
      const datos = { id: d.id, ...d.data() };
      delete datos.pin_hash; delete datos.pin_sal;
      return JSON.parse(JSON.stringify(datos, (k, v) => (v && typeof v === 'object' && typeof v.seconds === 'number' && typeof v.nanoseconds === 'number' ? new Date(v.seconds * 1000).toISOString() : v)));
    });
  }
  return salida;
}

// ── Datos de ejemplo ────────────────────────────────────────────────────────

const EJEMPLOS = [
  ['Bota vaquera Roper café', 'Talla 8', 'botas', 18999, 9800, 4],
  ['Bota vaquera Roper café', 'Talla 9', 'botas', 18999, 9800, 6],
  ['Bota vaquera Roper café', 'Talla 10', 'botas', 18999, 9800, 3],
  ['Bota punta cuadrada negra', 'Talla 9', 'botas', 22999, 12500, 5],
  ['Bota exótica avestruz miel', 'Talla 9.5', 'botas', 44999, 26000, 2],
  ['Botín de trabajo piel', 'Talla 10', 'botas', 15999, 8200, 4],
  ['Bota vaquera dama bordada', 'Talla 7', 'botas', 17999, 9400, 3],
  ['Sombrero tejana 10X arena', 'Talla 7 1/4', 'sombreros', 12999, 6400, 5],
  ['Sombrero de palma Sahuayo', 'Talla 7', 'sombreros', 6999, 3100, 8],
  ['Sombrero fieltro negro 4X', 'Talla 7 1/8', 'sombreros', 9999, 5200, 2],
  ['Texana infantil', 'Unitalla', 'sombreros', 3499, 1500, 6],
  ['Cinturón piel grabado café', 'Talla 34', 'cinturones', 5999, 2600, 7],
  ['Cinturón piel grabado café', 'Talla 36', 'cinturones', 5999, 2600, 5],
  ['Cinto piteado artesanal', 'Talla 36', 'cinturones', 18999, 11000, 2],
  ['Hebilla charra plateada', '', 'cinturones', 4999, 2100, 9],
  ['Hebilla herradura dorada', '', 'cinturones', 3999, 1700, 1],
  ['Camisa vaquera cuadros azul', 'M', 'camisas', 5499, 2500, 6],
  ['Camisa vaquera cuadros azul', 'L', 'camisas', 5499, 2500, 8],
  ['Camisa bordada charra blanca', 'L', 'camisas', 7999, 3900, 4],
  ['Blusa vaquera dama flecos', 'M', 'camisas', 6499, 3000, 3],
  ['Jeans corte bota', '32x32', 'pantalones', 6999, 3400, 10],
  ['Jeans corte bota', '34x32', 'pantalones', 6999, 3400, 9],
  ['Jeans dama bordado', 'Talla 9', 'pantalones', 7499, 3600, 5],
  ['Cartera piel repujada', '', 'accesorios', 3999, 1600, 12],
  ['Paliacate rojo', '', 'accesorios', 599, 180, 30],
  ['Corbata de bolo turquesa', '', 'accesorios', 2499, 950, 6],
  ['Grasa para botas', '', 'accesorios', 899, 350, 0],
  ['Espuelas decorativas', 'Par', 'accesorios', 8999, 4800, 2],
];

export async function cargarEjemplos() {
  const lote = writeBatch(db);
  const t = ahora();
  EJEMPLOS.forEach(([nombre, detalle, categoria_id, precio, costo, stock], i) => {
    const ref = doc(col('productos'));
    lote.set(ref, {
      nombre, detalle, sku: siguienteSku(i), codigo: '', categoria_id, precio, costo, gravable: true, incluye_impuesto: false,
      controla_stock: true, stock, stock_minimo: 2, activo: true, foto_v: 0, eliminado: false, creado: t, actualizado: t,
    });
    if (stock > 0) lote.set(doc(col('movimientos_stock')), { producto_id: ref.id, producto_nombre: detalle ? `${nombre} (${detalle})` : nombre, tipo: 'inicial', cantidad: stock, nota: 'Existencia inicial', fecha: t, quien: quien().nombre, ref: null });
  });
  anotarActividad(lote, { tipo: 'producto', mensaje: `Cargó ${EJEMPLOS.length} productos de ejemplo` });
  await lote.commit();
}
