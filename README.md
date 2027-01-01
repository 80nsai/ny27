# NY27

Guía web móvil del viaje a Nueva York (21 a 27 de marzo de 2027). Web estática, sin compilación. Publicable en GitHub Pages (usuario.github.io/ny27/).

## Estructura
- `index.html`, `css/styles.css`, `js/app.js`
- `data/dia-1.json` … `dia-6.json`: contenido. Cambiar un dato aquí no exige tocar el código.
- `fonts/`: Inter 400, 500 y 700 (licencia SIL OFL).
- `img/cabecera.png` e `icons/*.svg`: provisionales; sustituir por los de Figma.
- `manifest.webmanifest`, `service-worker.js`, `icons/app-icon-*.png`: instalación y modo sin conexión.

## Formato de cada día (`data/dia-N.json`)
- `fecha` ("2027-03-21"), `transporte` (`minutos`, `linea`, `salida`, `direccion`, `transbordos`, `llegada`).
- `tramos`: lista con `etiqueta` ("Mañana", "Comida", "Tarde") y `zonas`.
- Cada zona: `id` (recomendado), `nombre`, `descripcion` (opcional) y las listas `lugares`, `comer`, `tiendas`, `cine`, `wc`.
- Cada elemento: `id` (recomendado), `nombre`, `direccion` y `descripcion` (opcional). El `id` es un texto corto y estable (`"ny-comer-joes"`); si falta, la app usa el nombre. No cambiarlo una vez puesto. Con nombre y dirección se construye el enlace a Google Maps.
- Una lista vacía o ausente no se muestra. Los campos que empiezan por `_` se ignoran.

## Sin conexión
Red primero y copia guardada como respaldo. Si se añaden o renombran archivos, añadirlos a `PRECACHE` en `service-worker.js` y subir `CACHE` (`ny27-v4` → `ny27-v5`).

## Tiempo
Open-Meteo (gratuito, sin clave), Manhattan. Pide atribución (CC BY 4.0).

## Datos del usuario (solo en el móvil)
Gastos y cambios de la lista se guardan en `localStorage` del navegador (`ny27-gastos-v1`, `ny27-lista-v1`). No van al repositorio ni a ningún servidor.
- Los cambios de la lista van por encima del JSON: añadir, editar, ocultar y reordenar no modifican `data/`. Se asocian a cada elemento por su `id` (o por su nombre), no por su posición. Si se renombra un elemento en el JSON, sus cambios dejan de aplicarse.
- "Exportar mis cambios" (al final de la ficha de zona) genera un JSON `{"cambios":[{dia, zona, seccion, anadir, editar, ocultar, orden}]}` para incorporarlo al contenido desde un ordenador.
- Se pierden si se borran los datos del sitio en Safari. Safari y la app de la pantalla de inicio guardan datos separados: usar solo una.
