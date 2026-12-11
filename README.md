# Rancho Sofía POS

Punto de venta para **Rancho Sofía**, tienda vaquera en Leamington, Ontario.
Son tres aplicaciones web en español que comparten los mismos datos en Firebase:

| Aplicación | Para quién | Dirección |
| --- | --- | --- |
| **Backoffice** | Gerente, en computadora | `https://ranchosofiapos.web.app/backoffice/` |
| **Caja** | Empleados, en la caja registradora | `https://ranchosofiapos.web.app/caja/` |
| **App del gerente** | Gerente, en el teléfono | `https://ranchosofiapos.web.app/app/` |

La portada `https://ranchosofiapos.web.app/` enlaza a las tres.

## Qué hace cada una

**Backoffice** — panel del día, movimiento en vivo, transacciones y devoluciones,
productos (precio, costo, margen, si cobra HST y si el precio ya lo incluye),
categorías, etiquetas con código para productos sin código de barras, importar y
exportar CSV, inventario y kardex, cajas y cortes, reportes, y ajustes (tienda,
impuestos, empleados con PIN, cuentas de acceso, respaldo de datos).

**Caja** — pantalla de cobro para el empleado: mosaico de productos, búsqueda por
nombre o clave, lector de códigos USB, artículo libre, descuentos (con autorización
del gerente sobre el límite), efectivo con redondeo a 5¢, débito, crédito y pago
mixto, tickets en espera, recibo, devoluciones, entradas y salidas de efectivo y
corte de caja. Sigue cobrando sin internet y sincroniza al reconectarse.

**App del gerente** — lo mismo que el Backoffice en formato de teléfono: resumen del
día, catálogo, alta y edición de productos, ajuste de existencias, ventas,
devoluciones, cortes y reportes. Incluye **escáner de códigos con la cámara** para
buscar, crear, modificar o eliminar un producto.

## Publicar en Firebase (una sola vez)

1. En la [consola de Firebase](https://console.firebase.google.com/), proyecto `ranchosofiapos`:
   - **Authentication → Método de acceso → Correo electrónico/contraseña → Habilitar.**
   - **Firestore Database → Crear base de datos** (modo producción; región `northamerica-northeast2`, Toronto, o la que prefiera).
2. En una computadora con [Node.js](https://nodejs.org/) instalado, dentro de esta carpeta:

   ```bash
   npm install -g firebase-tools
   ```

   ```bash
   firebase login
   ```

   ```bash
   firebase deploy
   ```

   `firebase deploy` publica el sitio, las reglas de seguridad y los índices.
   Para publicar cambios posteriores basta repetir ese último comando.

## Primer uso

1. Abra `https://ranchosofiapos.web.app/backoffice/`. La primera vez aparece el
   asistente de instalación: ahí se crea la cuenta del gerente (correo, contraseña y
   PIN) y los datos de la tienda. Solo se puede hacer una vez.
2. En **Ajustes → Cuentas de acceso** cree una cuenta para la caja (rol *Caja*). Es la cuenta
   con la que se inicia sesión en el dispositivo de la caja; no puede cambiar
   precios, productos ni ajustes.
3. En **Ajustes → Empleados y PIN** registre a cada empleado con su PIN. En la caja cada
   quien se identifica con su PIN, así cada venta queda a su nombre.
4. En **Productos** capture el catálogo (o impórtelo por CSV). El asistente de
   instalación ofrece cargar productos de ejemplo si quiere ver el sistema con datos.

## Instalar las aplicaciones

Son aplicaciones web instalables (PWA): no se descargan de una tienda, se instalan
desde el navegador y quedan con su propio icono.

- **Computadora (Chrome o Edge):** abra la dirección y pulse el icono de instalar en
  la barra de direcciones, o menú ⋮ → *Instalar aplicación*.
- **Android (Chrome):** abra la dirección → menú ⋮ → *Instalar aplicación*.
- **iPhone / iPad (Safari):** abra la dirección → *Compartir* → *Agregar a inicio*.

## Productos sin código de barras

La mayoría de los productos no trae código, así que cada uno recibe una clave interna
(`RS-00001`, `RS-00002`…). En la caja se encuentran por mosaico, nombre o clave. Si
quiere escanearlos, **Productos → seleccionar → Imprimir etiquetas** imprime etiquetas con el
precio y un código de barras de esa clave, que leen tanto la app como un lector USB.

## Desarrollo

Sin paso de compilación: HTML, CSS y módulos JavaScript en `public/`.

```bash
npm install
```

```bash
npm test
```

```bash
npm run emuladores
```

Con los emuladores abiertos, `http://localhost:5000/` usa un proyecto de prueba
local y no toca los datos reales.

| Carpeta | Contenido |
| --- | --- |
| `public/compartido/` | Sistema de diseño, capa de datos, cálculos, recibos, escáner |
| `public/backoffice/`, `public/caja/`, `public/app/` | Las tres aplicaciones |
| `public/vendor/` | SDK de Firebase y ZXing (incluidos, sin CDN) |
| `firestore.rules`, `firestore.indexes.json` | Reglas de seguridad e índices |
| `pruebas/` | Pruebas de los cálculos (impuestos, redondeo, cortes) |

## Notas

- Montos en centavos; HST 13 % configurable; redondeo de efectivo a 5¢ solo sobre la
  parte pagada en efectivo; horario de `America/Toronto`.
- La cuenta de la caja puede leer el catálogo completo, incluido el costo de los
  productos, aunque la pantalla de la caja no lo muestra.
- Si dos dispositivos usan la misma caja al mismo tiempo, los folios pueden
  repetirse: use una caja por dispositivo (se crean en **Cajas**).
