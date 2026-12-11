// Lectura de códigos de barras: con la cámara (app del gerente) y con lector USB/Bluetooth (caja).
// Usa el detector nativo del navegador cuando existe y ZXing como respaldo (iPhone, Firefox).

const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code'];

let promesaZxing = null;
function cargarZxing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  if (!promesaZxing) {
    promesaZxing = new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = '/vendor/zxing.min.js';
      s.onload = () => ok(window.ZXing);
      s.onerror = () => { promesaZxing = null; mal(new Error('No se pudo cargar el lector de códigos.')); };
      document.head.appendChild(s);
    });
  }
  return promesaZxing;
}

async function crearDetector() {
  if ('BarcodeDetector' in window) {
    try {
      const soportados = await window.BarcodeDetector.getSupportedFormats();
      const formatos = FORMATOS.filter((f) => soportados.includes(f));
      if (formatos.length) {
        const nativo = new window.BarcodeDetector({ formats: formatos });
        return async (video) => (await nativo.detect(video))[0]?.rawValue || null;
      }
    } catch { /* se usa ZXing */ }
  }
  const Z = await cargarZxing();
  const pistas = new Map();
  pistas.set(Z.DecodeHintType.POSSIBLE_FORMATS, [
    Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E,
    Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.CODE_39, Z.BarcodeFormat.ITF, Z.BarcodeFormat.CODABAR, Z.BarcodeFormat.QR_CODE,
  ]);
  pistas.set(Z.DecodeHintType.TRY_HARDER, true);
  const lector = new Z.MultiFormatReader();
  lector.setHints(pistas);
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const w = video.videoWidth; const h = video.videoHeight;
    if (!w || !h) return null;
    // Recorta la franja central (donde está la mira) para leer más rápido.
    const rw = Math.round(w * 0.9); const rh = Math.round(h * 0.6);
    lienzo.width = rw; lienzo.height = rh;
    ctx.drawImage(video, (w - rw) / 2, (h - rh) / 2, rw, rh, 0, 0, rw, rh);
    try {
      const fuente = new Z.HTMLCanvasElementLuminanceSource(lienzo);
      const mapa = new Z.BinaryBitmap(new Z.HybridBinarizer(fuente));
      return lector.decodeWithState(mapa).getText();
    } catch { return null; } finally { lector.reset(); }
  };
}

/**
 * Enciende la cámara trasera en `video` y llama alLeer(codigo) por cada lectura.
 * Devuelve { detener(), linterna(encendida), tieneLinterna }.
 */
export async function iniciarEscaner(video, alLeer, { pausaMs = 1500 } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara.');
  let flujo;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    if (e.name === 'NotAllowedError') throw new Error('Permita el uso de la cámara para escanear códigos.');
    if (e.name === 'NotFoundError') throw new Error('No se encontró una cámara en este dispositivo.');
    throw new Error('No se pudo abrir la cámara.');
  }
  video.srcObject = flujo;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play().catch(() => {});

  let activo = true; let ultimo = ''; let ultimoT = 0; let detectar = null;
  crearDetector().then((d) => { detectar = d; }).catch((e) => console.error(e));

  const ciclo = async () => {
    if (!activo) return;
    if (detectar && video.readyState >= 2) {
      try {
        const codigo = await detectar(video);
        const t = Date.now();
        if (codigo && (codigo !== ultimo || t - ultimoT > pausaMs)) {
          ultimo = codigo; ultimoT = t;
          alLeer(String(codigo).trim());
        }
      } catch { /* cuadro sin código */ }
    }
    if (activo) setTimeout(ciclo, 140);
  };
  ciclo();

  const pista = flujo.getVideoTracks()[0];
  const tieneLinterna = !!pista.getCapabilities?.().torch;
  return {
    tieneLinterna,
    linterna: (encendida) => pista.applyConstraints({ advanced: [{ torch: !!encendida }] }).catch(() => {}),
    detener: () => { activo = false; flujo.getTracks().forEach((t) => t.stop()); video.srcObject = null; },
  };
}

/**
 * Lectores USB/Bluetooth: escriben el código como si fuera un teclado muy rápido y terminan con Enter.
 * Llama alLeer(codigo) cuando detecta esa ráfaga fuera de un campo de texto.
 * Devuelve una función para dejar de escuchar.
 */
export function escucharLector(alLeer, { minimo = 4, maxPausaMs = 45 } = {}) {
  let bufer = ''; let ultimo = 0;
  const manejar = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const enCampo = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.hasAttribute('data-lector');
    const t = performance.now();
    if (t - ultimo > maxPausaMs) bufer = '';
    ultimo = t;
    if (e.key === 'Enter') {
      if (bufer.length >= minimo && !enCampo) { e.preventDefault(); alLeer(bufer); }
      bufer = '';
    } else if (e.key.length === 1) bufer += e.key;
  };
  document.addEventListener('keydown', manejar, true);
  return () => document.removeEventListener('keydown', manejar, true);
}
