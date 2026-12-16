# Blackline — réplica cinematográfica SPA

Implementación local de la [referencia de Ascenta Studio](https://ascentastudio.com/blackline/) con Vite, TypeScript y Canvas 2D. Incluye el recorrido por scroll, entradas de cámara, giros de coche y moto, cuatro colores, humo ambiental y composición vertical adaptativa. Utiliza los recursos originales autorizados.

La implementación está preparada para revisión. Se corrigió y verificó en Chromium un fallo que impedía cargar los fotogramas de alta resolución. Dos frames comparados con el original presentan píxeles de Canvas idénticos; también se comprobó alta calidad en escritorio DPR 2, móvil emulado y sin Worker. La revisión integral de interacción y rendimiento sigue pendiente. Consulta [el informe de validación](docs/validacion-blackline.md).

## Ejecutar

Requiere Node.js 24 o posterior y npm. Las dependencias y los 67 recursos ya están presentes en este workspace.

```sh
npm run dev
```

Abre `http://127.0.0.1:5173`. En una copia nueva, instala primero las dependencias con `npm ci`.

```sh
npm run typecheck
npm test
npm run assets:verify
npm run build
npm run build:verify
npm run preview
```

`build` genera `dist/`, incluido el material multimedia. `preview` sirve esa compilación en `http://127.0.0.1:4173`.

Para preparar una compilación bajo `/blackline/`:

```sh
PUBLIC_BASE=/blackline/ npm run build
```

La resolución de rutas de esa variante se comprobó en los archivos compilados. Falta comprobarla servida por HTTP.

## Recursos y pruebas

Los originales están en `public/media/blackline/2f62de9ec9/`: unos 250 MB decimales en disco entre todos los perfiles. El navegador selecciona el perfil y solicita intervalos; ese tamaño no equivale a la descarga inicial.

`npm run assets:verify` comprueba SHA-256, tamaños, particiones y estructura WebP de todos los paquetes. `npm run assets:fetch` reutiliza archivos válidos y recupera los ausentes desde las URL congeladas del manifiesto; requiere conexión al sitio original. La app utiliza rutas locales durante su funcionamiento.

La comprobación opcional de decodificación completa utiliza Python y Pillow:

```sh
python3 scripts/verify-asset-decode.py
```

No instala Python ni Pillow. El resultado queda en `docs/referencia/blackline/asset-decode-report.json`.

Las pruebas de navegador están preparadas para Chromium en escritorio y móvil emulado:

```sh
npm run test:e2e -- --list
npm run test:e2e
```

El segundo comando inicia el servidor de desarrollo si hace falta. Requiere Google Chrome en `/usr/bin/google-chrome`, o indicar su ejecutable mediante `CHROME_PATH`. La suite contiene 12 casos al aplicar los dos perfiles. **En esta sesión solo se comprobó su registro y tipado; no se ejecutaron los recorridos.** La emulación móvil no sustituye Safari de iPhone ni Android físicos.

## Organización

| Ruta | Responsabilidad |
| --- | --- |
| `src/cinematic/engine.ts` | Estados, controles, capas y reloj de animación |
| `src/cinematic/timeline.ts` | Fotogramas, pausas y aparición de textos |
| `src/cinematic/viewport.ts` | Encuadres, recortes y orientación |
| `src/cinematic/frames.ts` | Selección de calidad, prioridades y caché de frames |
| `src/cinematic/protocol.ts` | Previsualizaciones e intervalos HTTP Range con fallback `200` |
| `src/cinematic/transport.ts`, `decode.worker.ts` | Trabajo asíncrono y decodificación con alternativa en el hilo principal |
| `index.html`, `src/styles/` | Contenido original, composición y accesibilidad |
| `docs/plan-replica-blackline.md` | Guion técnico, decisiones y tareas pendientes |
| `docs/referencia/blackline/` | Fuentes, capturas y trazas del original; manifiestos locales |

El motor detiene su RAF cuando no hay cambios, cierra bitmaps al expulsarlos de caché y destruye Worker, peticiones y listeners al desmontarse. Los límites de caché controlan recursos propios; no representan toda la memoria del navegador.

Se mantiene el formulario demostrativo y el regreso al azul al girar un vehículo. Movimiento reducido utiliza vistas discretas, evita humo automático y elimina inercia. Los controles ocultos salen del recorrido de teclado y el configurador ofrece giro por teclado y retorno con Escape.

No se incorporaron React, Vue ni GSAP: el contenido prerenderizado y una única landing permiten un motor nativo sin esas dependencias de producción. Una futura integración puede montar y destruir `CinematicEngine` desde su componente anfitrión.
# webs-cinematica-demo1
