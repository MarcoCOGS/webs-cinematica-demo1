# Validación de la réplica de Blackline

Fecha: 15 de diciembre de 2026, hora de Lima.

**Resultado:** SPA implementada y compilada; comprobaciones sin servidor completadas y regresión de calidad verificada en Chromium. Inicialmente localhost rechazó las conexiones y se terminó la validación sin servidor por instrucción del usuario. En la revisión posterior de sus capturas, el servidor existente ya fue accesible desde Chrome DevTools MCP: se encontró y corrigió un fallo de carga de alta resolución. La revisión integral de fidelidad, interacción y rendimiento permanece pendiente.

La referencia es la versión `2f62de9ec9` del [sitio original](https://ascentastudio.com/blackline/). Las capturas y trazas de `referencia/blackline/` corresponden al original. No son capturas ni métricas de la réplica.

## Comprobaciones ejecutadas

Entorno: Linux, Node.js 24.21.0, npm 11.19.1, TypeScript 6.0.3 y Vite 8.3.0. Versiones fijadas mediante `package-lock.json`; todas las dependencias npm son de desarrollo.

| Comprobación | Resultado y alcance |
| --- | --- |
| `npm run typecheck` | Correcto. Incluye motor, Worker, pruebas unitarias, pruebas E2E y configuraciones |
| `npm test` | 10 pruebas correctas: las nueve iniciales de timeline/caché/protocolo y una regresión del receptor global de `fetch`, causa del fallo de alta resolución |
| `npm run assets:verify` | 67 archivos, 249.865.254 bytes; SHA-256 y tamaños coincidentes, 3.121 frames de alta calidad y 1.009 previews con estructura WebP válida |
| Decodificación completa con Pillow 10.2.0/libwebp | 3.121 frames de alta calidad, 1.009 previews y 36 imágenes estáticas decodificados: 4.166 imágenes, cero errores |
| Vídeo con ffprobe/ffmpeg | H.264, 1920 × 1080, 146 frames, duración de 6,083333 s. Decodificación completa sin errores |
| Fuente con `fc-scan` | WOFF2 reconocida como Archivo |
| `npm run build` | Correcto; `dist/` incluye los 67 recursos locales |
| `npm run build:verify` | Rutas compiladas válidas, recursos locales presentes, hashes de multimedia copiada correctos y diagnóstico de desarrollo ausente |
| Compilación de prueba con `PUBLIC_BASE=/blackline/` | Correcta; HTML, CSS, Worker y referencias locales resuelven con esa base en los archivos generados. No se probó mediante HTTP |
| `npm run test:e2e -- --list` | 12 casos registrados: seis escenarios × escritorio y móvil emulado. Tipado correcto. **Recorridos no ejecutados** |

La decodificación con libwebp comprueba la integridad de los píxeles del material. La revisión posterior en Chromium comprobó además la carga y el dibujo real de los frames indicados debajo. Las respuestas de las pruebas unitarias son simuladas; se verificó por separado una respuesta real `206` del servidor de desarrollo.

## Corrección de pérdida de calidad

El navegador reprodujo el problema antes del cambio: `rendered: film:90:90:low`, cero fotogramas de alta calidad recibidos y error `Failed to execute 'fetch' on 'WorkerGlobalScope': Illegal invocation`. La imagen de 640 × 360 se ampliaba al Canvas de escritorio; esperar no recuperaba detalle porque los intervalos de alta resolución fallaban.

`RangeClient` guardaba la función nativa `fetch` y la invocaba como método de su propia instancia. Chromium exige un receptor global válido. Se enlazó con `globalThis`, válido tanto en Window como en Worker. Se añadió una prueba que exige ese receptor en las peticiones por intervalo. No se modificaron ni recomprimieron recursos.

Comprobaciones realizadas mediante Chrome DevTools MCP sobre `http://localhost:5173/` y el sitio original:

| Caso | Resultado |
| --- | --- |
| Escritorio 1440 × 900, DPR 1, frames 28 y 90 | Ambos dibujan la versión 1920 × 1080. SHA-256 de los píxeles RGBA del Canvas idéntico al original en cada frame; transformación del escenario idéntica |
| Escritorio 1440 × 900, DPR 2, frame 28 | Perfil `g`, frame exacto de alta calidad en Canvas 2560 × 1440, sin error |
| Móvil emulado 390 × 844, DPR 2, frame 28 | Paquete vertical recortado, Canvas 1024 × 1280, frame exacto de alta calidad, sin error |
| Worker no disponible, frame 28 | Alternativa del hilo principal dibuja 1920 × 1080 en alta calidad, sin error |
| Petición real `Range: bytes=0-11` | HTTP `206`, `Content-Range: bytes 0-11/23842616`, 12 bytes con cabecera RIFF/WebP |

El [informe de regresión de calidad](referencia/blackline/quality/quality-regression-report.json) conserva estados, hashes, perfiles y resultado HTTP. La igualdad de píxeles se refiere al Canvas en esos dos frames y condiciones; no certifica toda la página, los controles, todos los frames ni el rendimiento durante scroll rápido o con red lenta. Una previsualización transitoria puede seguir siendo necesaria mientras se carga un nuevo tramo.

Informes generados:

- [Decodificación de imágenes](referencia/blackline/asset-decode-report.json).
- [Comprobación del build normal](referencia/blackline/build-check-report.json).
- [Comprobación de subruta](referencia/blackline/subpath-build-check-report.json).
- [Manifiesto de multimedia](referencia/blackline/media-manifest.json).

## Tamaños de compilación

Medición local con `gzipSync`, nivel 6. La compresión aplicada por un servidor puede variar.

| Recurso | Sin comprimir | Gzip |
| --- | ---: | ---: |
| JavaScript de aplicación | 66.904 bytes | 25.026 bytes |
| JavaScript del Worker | 5.231 bytes | 2.077 bytes |
| CSS | 10.733 bytes | 3.190 bytes |

Aplicación y Worker suman 27.103 bytes gzip: por debajo del presupuesto propuesto de 100 KiB para JavaScript propio. Este resultado excluye imágenes, secuencias, fuente, vídeo y cabeceras de red. El material completo de todos los perfiles ocupa unos 250 MB decimales y no debe interpretarse como descarga inicial.

El modo de pruebas incorpora un diagnóstico adicional y omite la copia de multimedia. El build normal elimina `window.__BLACKLINE__`.

## Implementación revisada en código

- Timeline original de 409 frames, 506 unidades y pausas en 120, 264 y 408; secuencias de entrada de 73 frames y giros circulares de 137/142 frames.
- Textos, fuente, capas y recortes derivados de los originales. Se conservan los datos de encuadre vertical, incluidas las dimensiones cambiantes de los paquetes recortados.
- Motor nativo con un RAF que se solicita cuando hay trabajo. Se separan lecturas de viewport y escrituras de animación, y se evita redibujar el mismo bitmap sin cambios.
- Worker de carga/decodificación con alternativa en el hilo principal. Un Worker no disponible, incompatible o sin respuesta deja paso a esa alternativa.
- Previews progresivas, ventanas de alta calidad y preparación de configuradores cerca de su uso. Los giros completos no se solicitan al entrar en la página.
- Cachés LRU por bytes, `ImageBitmap.close()` al expulsar, control de concurrencia y protección ante respuestas tardías tras desmontaje. La ventana de decodificación se limita también por dimensiones para evitar que su propio conjunto de trabajo expulse frames que sigue solicitando.
- Gestos, inercia, retorno de cámara, barrido de color, restauración de foco, Escape y cancelación durante una transición.
- Pausa de vídeo y RAF al ocultar la pestaña; reconstrucción del perfil al cambiar orientación; eventos de recuperación de contexto y reintento al volver la conexión.

Los presupuestos configurados son 64 MiB de bitmaps y 24 MiB comprimidos en perfil ligero; 160/64 MiB en escritorio. El fallback de servidores que responden `200` conserva además hasta 32 MiB en perfil ligero o 64 MiB en escritorio. Existen buffers de peticiones y decodificaciones en curso y recursos DOM/vídeo/GPU fuera de esos contadores. **Estos límites no son una medición de memoria total ni una prueba de ausencia de fugas.**

## Diferencias intencionales

1. Vite + TypeScript modular y Canvas 2D en todos los perfiles. La ruta WebGL del original no se portó sin una comparación que justifique su incorporación.
2. Carga por intención y cachés acotadas, en lugar de precargar y retener indiscriminadamente todas las secuencias.
3. `prefers-reduced-motion`: vistas discretas por sección, entrada directa al configurador, sin humo automático, inercia ni barrido animado.
4. Controles ocultos retirados del foco, diálogo con retorno de foco, ayuda y controles de giro por teclado. Control para pausar humo disponible mediante foco/hover.
5. Alternativa estática si el motor no puede arrancar o no obtiene frames al inicio. Sin JavaScript, el contenido permanece legible y el envío del formulario queda deshabilitado. Se evita mostrar el layout estático de forma transitoria durante el arranque normal.
6. Recursos propios, sin analítica del original. El enlace de atribución continúa apuntando a Ascenta Studio y solo se abre por acción del visitante.

Se conserva el aviso de formulario demostrativo: el envío se intercepta y muestra “Nothing was sent”. El giro muestra el azul original; los colores alternativos se aplican a la vista fija, como en la referencia.

## Validación pendiente

| Área | Trabajo necesario |
| --- | --- |
| Fidelidad visual | Ampliar la comparación ya realizada en frames 28/90 a los ocho puntos del relato y ambos configuradores, con condiciones congeladas |
| Interacción | Ejecutar Playwright; probar scroll manual, arrastre, inercia, cancelaciones, selección rápida de colores, salida por exterior y foco |
| Responsive | Escritorio 1440 × 900 y móvil 390 × 844, tamaños adicionales del plan y cambio de orientación durante el configurador |
| Red real | Tras comprobar `206` local, verificar fallback `200` en navegador, transferencia inicial, primer recorrido con red lenta/interrumpida y recuperación |
| Rendimiento | Medir primera escena, LCP, CLS, tareas largas y tiempos de frame; distinguir descarga fría, recorrido caliente y configurador |
| Ciclo de vida | Diez ciclos de entrada/salida, remount, pestaña oculta y pérdida/restauración real de contexto; observar memoria |
| Dispositivos | Safari en iPhone y Chrome en Android físicos, tacto, energía y límites de memoria |
| Accesibilidad | Revisión en navegador con teclado, lector de pantalla y movimiento reducido |

No hay todavía métricas de rendimiento de la réplica ni certificación de 60 FPS. Los valores de LCP 406/1303 ms del plan pertenecen exclusivamente al original.

Para continuar, los comandos están en [README.md](../README.md). La suite preparada cubre relato en ambas direcciones, colores y giro por teclado, interrupción/remount, fallo de Worker, movimiento reducido, formulario demo y fallo total de multimedia. La comprobación física de gestos y la comparación visual requieren revisión adicional.
