# Plan de réplica cinematográfica de Blackline

Fecha: 15 de diciembre de 2026, hora de Lima.

Referencia: <https://ascentastudio.com/blackline/>.

Estado: **implementación local realizada por Codex; corrección de calidad verificada en Chromium; revisión integral pendiente**. Tras la primera entrega sin servidor, la revisión de capturas permitió reproducir y corregir un fallo de carga de alta resolución. Dos frames presentan píxeles de Canvas idénticos al original bajo las mismas condiciones. Consulta [el informe de validación](validacion-blackline.md) y [el README](../README.md) para el alcance comprobado y los comandos.

## 1. Resultado esperado y alcance

Construir en este proyecto una SPA que reproduzca la apariencia, el recorrido por scroll y las interacciones de Blackline, reutilizando sus recursos originales. Conservar toda la secuencia narrativa en escritorio y móvil, adaptando resolución, precarga y caché a la capacidad del dispositivo.

Prioridades, en este orden:

1. Conservar recursos, composición, encuadres, tipografía, tiempos y comportamientos de la referencia.
2. Mantener una respuesta fluida al scroll y a los gestos, con carga inicial breve y memoria acotada.
3. Separar el motor cinematográfico de la interfaz para facilitar mantenimiento e integración.

### Acuerdos explícitos del usuario

- Autoriza la reproducción y la reutilización de los archivos visuales originales.
- Solicita escritorio y móvil con calidad adaptativa, manteniendo la cinemática.
- Acepta React, Vue u otra solución adecuada; no ha elegido un framework concreto.
- Solicita el plan dentro de este proyecto y posteriormente encarga su ejecución a Codex.
- Ante el rechazo del entorno a abrir localhost, solicita finalizar las comprobaciones posibles sin servidor.

### Decisión de implementación

Se implementó una **web independiente con Vite + TypeScript nativo**, sin framework de interfaz obligatorio. No existía una aplicación anfitriona que exigiera React o Vue. El usuario autorizó continuar la ejecución del plan sin imponer otro framework.

El motor mantiene montaje y destrucción independientes para permitir una integración posterior con React/Vue si se solicita.

### Límites de esta réplica

- Conservar inicialmente marca, textos y vehículos para poder evaluar fidelidad. Una adaptación de contenido será una fase posterior si se solicita.
- El formulario original es una demostración: no envía reservas. Reproducir ese comportamiento y su aviso. No añadir un backend, correo ni una reserva ficticia exitosa.
- El cambio de color original se muestra en una vista fija; el giro vuelve al azul. Mantenerlo. Colores alternativos durante todo el giro ampliarían el alcance.
- No añadir nuevas escenas, cámaras libres, modelos 3D, sonidos, animaciones decorativas ni recursos generados con IA.
- Trabajar localmente. Este plan no solicita desplegar, publicar, crear infraestructura, iniciar Git, hacer commits ni modificar credenciales.

## 2. Evidencia disponible y sus límites

La inspección del 15 de diciembre identificó la versión de recursos `?v=2f62de9ec9`. Se conserva una copia del HTML, del script, del CSS y de las capturas. Esta versión es la referencia inicial para evitar cambios del sitio remoto durante el desarrollo.

| Archivo o carpeta | Uso |
| --- | --- |
| [audit.json](referencia/blackline/audit.json) | Hallazgos, timeline, tamaños, configuración y mediciones de laboratorio |
| [sequence-index.json](referencia/blackline/sequence-index.json) | Objeto `DATA` completo: cantidades, recortes y particiones/longitudes de los paquetes |
| [evidence-manifest.json](referencia/blackline/evidence-manifest.json) | Procedencia, versión, tamaños y SHA-256 de las referencias locales |
| [HTML original](referencia/blackline/source/original.html) | Estructura, textos, enlaces y atributos originales |
| [JavaScript original](referencia/blackline/source/script-original.js) | Fuente técnica para loader, timeline, perfiles e interacciones |
| [CSS original](referencia/blackline/source/styles-original.css) | Tipografía, composición, tamaños y transiciones |
| [capturas/](referencia/blackline/capturas/) | 20 capturas de escritorio y móvil emulado |
| [traces/](referencia/blackline/traces/) | Dos trazas de carga para abrir en Chrome DevTools |

`sequence-index.json` fue extraído del literal `DATA` del script guardado; se normalizaron decimales de JavaScript para convertirlos a JSON. No fue necesario ejecutar el JavaScript de la web para extraerlo.

**Los 67 archivos multimedia ya están descargados** en `public/media/blackline/2f62de9ec9/`. Su procedencia, tamaño y SHA-256 están en [media-manifest.json](referencia/blackline/media-manifest.json). La verificación distingue la estructura de los paquetes de su decodificación completa.

### Qué se verificó en el sitio original

- Código servido, estructura, recursos de red y variantes por perfil.
- Recorrido principal en escritorio 1440 × 900 y móvil emulado 390 × 844 con DPR 2.
- Entradas a los configuradores de coche y moto; cambio de color del coche; giro mediante eventos sintéticos y retorno con Escape.
- Diferencias de composición en orientación vertical.
- Carga de la página con caché HTTP omitida en dos perfiles de laboratorio.
- Diagnóstico de scroll programático con los recursos ya cargados.

### Qué falta verificar durante la implementación

- Safari de iPhone y Android en dispositivos físicos, interacción táctil real y consumo de memoria/energía.
- Rendimiento de la réplica, funcionamiento del servidor local con HTTP Range y comportamiento ante una red lenta o interrumpida.
- Igualdad visual determinista: las capturas existentes tienen humo y otros estados temporales que no se congelaron para una comparación píxel a píxel.
- No hay mediciones de usuarios reales ni una comparativa implementada entre React, Vue y TypeScript nativo.

### Punto de partida del workspace al preparar el plan

- Se encontraron las cuatro skills instaladas y enlaces hacia ellas desde `.kiro/skills/`.
- No se encontró código de la web ni `package.json` en la raíz al preparar este plan.
- `git status` informó que el directorio no es un repositorio Git reconocido. No se ha iniciado ni reparado Git.
- La preparación de este documento solo añadió `docs/`; no instaló librerías ni inició servidores.

La ejecución posterior añadió la SPA, dependencias de desarrollo, pruebas y recursos. No se inició ni reparó Git. Los intentos de abrir el servidor local devolvieron `EPERM`; el usuario indicó continuar sin servidor.

## 3. Arquitectura y decisiones propuestas

| Decisión | Propuesta | Motivo y condición |
| --- | --- | --- |
| Base | Vite + TypeScript nativo | Encaja con la implementación original y minimiza dependencias; supuesto hasta que se indique una integración |
| Render | Canvas 2D implementado en todos los perfiles | El contenido es prerenderizado; WebGL queda como experimento si una medición justifica su coste |
| Movimiento | Un único reloj de animación y control de progreso | Evitar varios bucles que compitan por el fotograma o el scroll |
| Recursos | Paquetes WebP originales, imágenes por capas y MP4 ambiental | Máxima fidelidad con el material existente |
| Carga y decodificación | Worker, `createImageBitmap` y alternativa compatible | Separar trabajo cuando el navegador lo permita, sin convertir el Worker en requisito para mostrar contenido |
| Interfaz | HTML semántico y CSS basado en el original | Mantener composición, texto seleccionable, controles y formulario |
| Distribución | Archivos estáticos propios con caché y soporte Range | El resultado debe funcionar sin depender del dominio original |
| Verificación | Typecheck, build, pruebas funcionales acotadas y Playwright | Comprobar progreso, transiciones, protocolos y fidelidad visual |

```mermaid
flowchart LR
    Input[Scroll y puntero] --> Timeline[Timeline y estados]
    Manifest[Manifiesto de recursos] --> Loader[Loader y Worker]
    Loader --> Cache[Cache acotada]
    Cache --> Renderer[Canvas y capas]
    Timeline --> Renderer
    Timeline --> UI[Textos, navegación y controles]
```

### Alternativas y criterio para incorporarlas

- **React o Vue:** incorporar si existe una preferencia o una aplicación anfitriona. Usar referencias o valores no reactivos para fotogramas y caché; reservar el estado de la UI para cambios discretos. No actualizar el árbol de componentes en cada tick.
- **GSAP + ScrollTrigger:** alternativa para expresar transiciones y progreso mediante timelines. La referencia usa lógica nativa; conservarla es la base de fidelidad. Incorporar GSAP solo con una ventaja concreta de mantenimiento o control y verificar que no altera el suavizado, las pausas ni los tiempos. No apilar un `scrub` adicional sobre el suavizado original sin recalibrarlo.
- **Vídeo controlado por scroll:** experimento posterior si las secuencias siguen excediendo el presupuesto de transferencia. Requiere comparar búsqueda hacia delante/atrás, precisión y respuesta táctil. No sustituir la base solo por suponer que será más rápido.
- **Three.js, Spline, Lottie y una librería adicional de smooth scroll:** no forman parte de la base propuesta. No resuelven una necesidad identificada de esta réplica.
- No introducir un router o un framework de servidor para una sola landing sin una necesidad adicional. Navegar entre escenas no exige rutas de aplicación.

### Organización implementada

Los módulos agrupan responsabilidades relacionadas:

```text
index.html
src/
  main.ts
  cinematic/
    engine.ts
    timeline.ts
    viewport.ts
    data.ts
    sequence-index.json
    protocol.ts
    transport.ts
    decode.worker.ts
    frames.ts
    cache.ts
    types.ts
  styles/
    reference.css
    main.css
public/
  media/blackline/2f62de9ec9/
scripts/
  fetch-reference-assets.mjs
  verify-assets.mjs
  verify-build.mjs
  verify-asset-decode.py
tests/
  unit/
  e2e/
docs/
  plan-replica-blackline.md
  referencia/blackline/
  validacion-blackline.md
```

Evitar una fragmentación mecánica: agrupar módulos si la implementación resulta pequeña. Resolver las URL de recursos desde una base configurable compatible con el `base` de Vite y con una publicación bajo subruta.

El motor debe tener un contrato de ciclo de vida claro: montar, recalcular viewport, pausar/reanudar y destruir. Al destruir: cancelar RAF y peticiones, terminar Worker, soltar capturas de puntero, restaurar scroll, desconectar observadores, revocar object URLs y cerrar bitmaps/texturas propios. Una respuesta asíncrona vieja no debe reactivar un motor destruido.

## 4. MCP y skills

Los MCP y las skills ayudan durante el desarrollo; no se incorporan al bundle de producción.

| Herramienta o skill | Cuándo usarla |
| --- | --- |
| Chrome DevTools MCP | Se utilizó para inspección, capturas, red, perfiles del original y adquisición de recursos |
| Playwright, mediante CLI o integración disponible | Gestos reales de navegador, recorridos repetibles y comparación visual; no exige otro MCP |
| [gsap-performance](../.agents/skills/gsap-performance/SKILL.md) | Revisar coste de animación, lecturas/escrituras de layout, reutilización y limpieza; aplicar sus instrucciones específicas de GSAP si se elige esa biblioteca |
| [gsap-scrolltrigger](../.agents/skills/gsap-scrolltrigger/SKILL.md) | Si se incorpora GSAP: progreso, pinning, scrub, recalculado y limpieza |
| [web-design-guidelines](../.agents/skills/web-design-guidelines/SKILL.md) | Revisar la UI implementada, foco, controles y accesibilidad; leer primero su `references/command.md` local |
| [vercel-react-best-practices](../.agents/skills/vercel-react-best-practices/SKILL.md) | Solo si la implementación incorpora React |

Las mismas skills están enlazadas desde `.kiro/skills/`. No reinstalarlas por defecto. Revisar `skills-lock.json` para identificar la versión instalada. Las referencias a skills relacionadas que no están instaladas no implican instalar todo su catálogo.

No es necesario otro MCP para ejecutar la SPA. La suite Playwright local no exige integración MCP. La imposibilidad de servir la réplica en este entorno impidió verificarla en navegador; las capturas y trazas existentes pertenecen al original.

## 5. Inventario y formato de los recursos

### Secuencias lógicas

| Clave | Uso | Fotogramas | Índices válidos |
| --- | --- | ---: | --- |
| `film` | Relato ligado al scroll | 409 | 0–408 |
| `tm` | Entrada/salida de cámara hacia la moto | 73 | 0–72 |
| `tc` | Entrada/salida de cámara hacia el coche | 73 | 0–72 |
| `rm` | Giro de la moto | 137 | 0–136, circular |
| `rc` | Giro del coche | 142 | 0–141, circular |

Hay 834 posiciones de fotograma entre las cinco secuencias. Las diferentes resoluciones son variantes de estas secuencias, no nuevas escenas.

### Perfiles de la fuente

| Perfil | Paquetes de alta calidad | Observaciones |
| --- | --- | --- |
| Escritorio normal | `ffilm_0.bin`, `ffilm_1.bin`, `ftm.bin`, `ftc.bin`, `frm.bin`, `frc.bin` | Base nominal 1920 × 1080; conjunto aproximado de 64,5 MB decimales |
| Escritorio de mayor resolución | `gfilm_0.bin`, `gfilm_1.bin`, `gfilm_2.bin`, `gtm.bin`, `gtc.bin`, `grm.bin`, `grc.bin` | Base nominal 2560 × 1440; conjunto aproximado de 96,7 MB decimales |
| Móvil horizontal | `mfilm.bin`, `mtm.bin`, `mtc.bin`, `mrm.bin`, `mrc.bin` | Base nominal 1280 × 720 |
| Orientación vertical | `pfilm.bin`, `ptm.bin`, `mtc.bin`, `prm.bin`, `mrc.bin` | Mezcla de recortes verticales y variantes móviles; no aplicar un recorte uniforme |

Los nombres de la tabla están bajo `media/b/` en el sitio original. El índice completo de particiones y longitudes está en `sequence-index.json`, propiedad `pk`.

También se necesitan:

- Paquetes de previsualización `l_*` y, para las secuencias con recorte vertical, `lp_*`. Resolver la combinación exacta desde `Reel` en el script original.
- Imágenes de `s/`, `sm/` y `sv/`: inicio, base de vehículos, colores y capas `pl_*`.
- `media/m/hero_humo.mp4`, observado en 1920 × 1080, duración aproximada 6,083 s y tamaño aproximado 3,14 MB decimales. Es un bucle ambiental silenciado.
- `media/archivo.woff2`, fuente variable Archivo. Conservar pesos y anchos empleados por el CSS.

No deducir que todos los fotogramas verticales son 1280 × 720: el código utiliza recortes de 1024 × 1280 y cambia a 1472 × 848 en determinados tramos. Usar `dims()`, `box()` y los datos `v` como referencia.

### Descargar y verificar, sin hotlinking en producción

Crear durante la ejecución un proceso repetible que:

1. Enumere los archivos desde la configuración y las referencias del HTML/script/CSS guardados. No recorrer ni copiar todo el sitio del estudio.
2. Descargue las variantes necesarias con concurrencia limitada y reintentos acotados.
3. Genere un manifiesto local con URL de procedencia, ruta, versión, tamaño, SHA-256, secuencia, perfil y estado de verificación.
4. Compare los tamaños esperados del índice con los paquetes recibidos y compruebe que los fotogramas se pueden decodificar.
5. Conserve los originales; cualquier variante optimizada debe tener un nombre y procedencia diferenciados.

No hacer de la disponibilidad actual de `/tmp` una dependencia. Si la versión remota cambió o un recurso falla, conservar las referencias congeladas, registrar el archivo que falta y solicitar solo el recurso imprescindible si no hay una alternativa fiel disponible. No sustituirlo silenciosamente por otra imagen.

### Protocolo de paquetes

- Los archivos `.bin` no son modelos 3D ni vídeos cifrados: contienen imágenes WebP empaquetadas.
- **Previsualización:** cabecera little endian con `uint32 n`, seguida de `n` pares `uint32(frameId), uint32(byteLength)`, y después los payloads WebP en ese orden. Los IDs no tienen por qué ser consecutivos. El loader original los procesa mientras llega el stream.
- **Alta calidad:** payloads WebP concatenados, sin esa cabecera. En `pk`, `f` identifica los archivos, `s` el índice inicial de cada partición y `l` la longitud de cada fotograma. Los offsets se acumulan desde cero dentro de cada partición.
- El agrupamiento original parte de `G = 4`; sus peticiones agrupan aproximadamente 4–12 fotogramas sin cruzar particiones.
- El servidor debe devolver `206` y el intervalo esperado para peticiones `Range`. Si devuelve un `200` completo, validar y reutilizar el archivo una sola vez. No descargarlo de nuevo para cada intervalo.
- Validar límites, longitud, respuesta incompleta y errores de decodificación. Evitar bucles de reintento o loaders que permanecen abiertos indefinidamente.

## 6. Guion técnico de la cinemática

### 6.1 Progreso: distinguir fotograma de unidad de scroll

La referencia no usa una relación lineal única entre scroll y fotograma. Tiene pausas para permitir lectura e interacción:

| Fotograma fijo | Unidades adicionales de pausa |
| --- | ---: |
| 120 | 14 |
| 264 | 14 |
| 408 | 70 |

El último fotograma es 408 y el recorrido total es de **506 unidades**. Una unidad no es un segundo ni un píxel. La referencia calcula:

```text
uOf(f, h) = f + suma de pausas de fotogramas anteriores a f
             + pausa[f] × h, cuando f tiene pausa

TOTAL = uOf(408, 1) = 506
PXU = max(6, round(altoViewport × 0.009))
scrollY objetivo = u × PXU
altoTrack = TOTAL × PXU + altoViewport
```

`h` expresa el avance dentro de una pausa, de 0 a 1. Portar también la inversa `at(u)` de la fuente. Casos útiles: `u = 127` sigue en el fotograma 120; `u = 285` está en el fotograma 264; `u = 457` está en el fotograma 408 dentro del tramo de selección.

El suavizado original se ajusta con `delta time`: usa una base de 0,22 para puntero fino y 0,5 para puntero grueso. Conservar la sensación hacia delante y hacia atrás y no fijar el avance al número de callbacks por segundo.

### 6.2 Aparición de textos

| Elemento | Tramo cinematográfico | Intervalo de unidades `u` |
| --- | --- | --- |
| `c-hero` | Entrada | −10 a 8 |
| `c-wash` | Lavado | 26 a 96 |
| `c-polish` | Pulido, incluye pausa 120 | 110 a 142 |
| `c-bike` | Acercamiento a moto | 160 a 202 |
| `c-coat` | Detalle del coche/faro, incluye pausa 264 | 258 a 300 |
| `c-light` | Transición luminosa | 344 a 378 |
| `c-wrap` | Selección de vehículos | 424 a 471 |
| `c-end` | Formulario | 479,4 a 515; el scroll termina en 506 |

Los valores anteriores son límites de aparición/desaparición, no periodos de opacidad constante. La fuente combina un fade de 7 unidades con un desplazamiento vertical de entrada/salida. La interacción se habilita cuando la opacidad supera aproximadamente 0,6.

Preservar el texto, las divisiones de línea para los viewports de referencia, el oscurecimiento lateral en escritorio y el inferior en vertical. No sustituir la secuencia por secciones independientes con fades genéricos.

### 6.3 Navegación y controles

| Acción | Destino o comportamiento original |
| --- | --- |
| Marca / inicio | `u = 0` |
| Detailing | `u = 40` |
| Coating | `u = 285` |
| Wraps | `u = 457` |
| Book a slot | `u = 506` |
| Clean it | `u = 128,4`, duración nominal de 4600 ms |

La navegación restante dura `min(3200, 700 + distanciaEnPixeles / 3)` ms. La animación de navegación se cancela ante wheel, touchstart o teclado; el usuario recupera el control. La preferencia de movimiento reducido evita este desplazamiento animado.

Los hotspots de coche y moto aparecen en la pausa del fotograma 408 entre aproximadamente `h = 0,06` y `h = 0,56`. Su posición depende de la transformación del escenario, no de coordenadas arbitrarias del viewport.

### 6.4 Configurador y estados

```text
scroll → go → bay → unspin → back → scroll
                  ↳ homing para volver al ángulo de cambio de color
```

| Estado | Responsabilidad |
| --- | --- |
| `scroll` | Relato, textos, navegación y hotspots |
| `go` | Bloquear scroll y recorrer la entrada `tm` o `tc` |
| `bay` | Giro circular, inercia, selector y botón de regreso |
| `unspin` | Volver al ángulo de salida por el camino corto |
| `back` | Reproducir la entrada en reversa y restaurar el relato |

Conservar:

- Entrada de 73 fotogramas con avance original de aproximadamente 0,62 por cada 16,7 ms: duración nominal cercana a 1,94 s, independiente del refresco.
- Al entrar se oculta la navegación y se conserva la posición del relato para el retorno.
- El arrastre horizontal controla el índice; al soltar hay inercia con factor de fricción original `0,94` por intervalo nominal de 16,7 ms.
- Tratamiento de `pointercancel`, liberación de captura y gestos breves. No dejar el scroll bloqueado tras una interrupción.
- Seleccionar un color desde otro ángulo primero vuelve al ángulo de referencia.
- El color se revela mediante un barrido de 700 ms, easing `1 - (1 - t)^3`, con máscara y franja luminosa.
- Los colores originales son Midnight blue `#16306e`, Satin black `#1b1c20`, Racing green `#0d3b2a` y Candy red `#a3101e`.
- El giro vuelve al azul y muestra el aviso correspondiente. No aparentar que hay secuencias completas de los demás colores.
- Salida con botón, Escape y clic en el exterior según los límites del vehículo. Restaurar foco y scroll al finalizar.

### 6.5 Composición y responsive

- Conservar la fuente Archivo, el fondo `#05070c`, el texto `#eef3ff` y los recortes angulares de botones. El CSS guardado es la referencia exacta para el resto de tokens.
- El escenario permanece fijo mientras un track proporciona longitud de scroll. Los textos son capas HTML independientes.
- En horizontal, la fuente cambia escala y anclaje según `LAND`; no aplicar siempre `object-fit: cover`.
- En vertical, utilizar `v.tp`, `v.cajas`, `v.fijos`, `v.placas` y `v.ancho` del índice. Las capas completan zonas del escenario y el encuadre cambia durante la narrativa.
- Separar orientación, tamaño, densidad y capacidad: un viewport vertical no equivale siempre a un teléfono de baja potencia.
- Conservar ambos vehículos seleccionables en vertical y no tapar los controles con los textos.
- La fuente recarga al cambiar de orientación; para la réplica se propone recalcular conservando progreso. Validar el resultado como mejora funcional explícita.
- Considerar barras dinámicas del navegador móvil y áreas seguras. Evitar saltos del relato por variaciones pequeñas de altura.
- El aspecto panorámico extremo se limita y enmascara en el original; comprobar al menos un viewport ancho además del de referencia.

## 7. Rendimiento y accesibilidad

### Política de carga propuesta

1. Dar prioridad al texto, fuente e imagen inicial, sin esperar la secuencia completa para mostrar la primera pantalla.
2. Cargar una previsualización del tramo activo y una ventana de alta calidad alrededor del fotograma esperado.
3. Anticipar en la dirección del movimiento; evitar que una inversión de scroll se convierta en una espera en blanco.
4. Preparar el configurador al acercarse al tramo de selección y según intención de uso. No descargar de inicio los giros completos de ambos vehículos.
5. Descartar trabajo obsoleto, deduplicar intervalos y acotar concurrencia, reintentos, blobs comprimidos y bitmaps decodificados.
6. Mostrar una imagen disponible mientras llega mayor calidad. No hacer que un fotograma ausente o un Worker fallido deje toda la pantalla vacía.
7. Dibujar cuando cambia la imagen o la composición; pausar el trabajo innecesario cuando no hay actividad o la página está oculta. Reanudar sin saltos temporales.

Un WebP pequeño puede ocupar varios MiB al decodificarse. Por ejemplo, `1920 × 1080 × 4` son aproximadamente 7,9 MiB por bitmap. Los límites por número de fotogramas deben traducirse a bytes, y `ImageBitmap.close()` debe ejecutarse cuando el recurso deja de utilizarse.

### Objetivos iniciales de ingeniería

Estos presupuestos son propuestas de partida, no resultados medidos ni garantías aprobadas por el usuario. Ajustarlos con evidencia antes de recortar fidelidad.

| Área | Objetivo propuesto | Comprobación |
| --- | --- | --- |
| JS inicial propio | ≤ 100 KiB comprimidos, sin incluir multimedia | Build de producción y análisis de recursos |
| Recursos críticos de entrada móvil | ≤ 1,5 MiB transferidos hasta poder mostrar el escenario inicial | Registro de red y marca `firstSceneReady`; distinguir descargas de fondo |
| Caché de bitmaps controlada | ≤ 64 MiB móvil y ≤ 160 MiB escritorio como valores iniciales | Contador por dimensiones; no equivale al total de memoria del navegador/GPU |
| Carga | LCP ≤ 2,5 s | Medición local repetida; datos reales posteriores si existe publicación |
| Respuesta | INP ≤ 200 ms cuando se disponga de una muestra válida | Interacciones reales y posterior medición de campo |
| Estabilidad | CLS ≤ 0,1 | Trazas, fuente, tamaños reservados y cambios de orientación |
| Fluidez | Objetivo de interfaz a 60 Hz en dispositivos objetivo | Duraciones de frames, frames perdidos y tareas largas; no solo frecuencia de RAF |
| Transferencia | Evitar descargar secuencias no solicitadas | Comparar carga inicial, recorrido y configurador por separado |
| Repetición | Sin crecimiento sostenido tras 10 entradas/salidas | Recursos activos, caché, Worker, listeners y memoria observable |

Los objetivos Web Vitals de campo se evalúan al percentil 75 por segmento de dispositivo; no afirmar que se cumplen con una sola ejecución local. Una media de 60 callbacks RAF por segundo tampoco prueba que se hayan presentado 60 imágenes por segundo.

### Baseline observada en el sitio original

| Prueba | Condiciones | Resultado observado |
| --- | --- | --- |
| Carga escritorio | 1440 × 900, DPR 1, sin throttling, caché HTTP omitida | LCP 406 ms; CLS 0; el LCP fue el título H1 |
| Carga móvil emulada | 390 × 844, DPR 2, CPU ×4, Fast 4G, caché HTTP omitida | LCP 1303 ms; CLS 0 |
| Scroll programático con recursos cargados | Mismo perfil móvil emulado; unos 7 s | Mediana RAF 16,7 ms, p95 16,8 ms, máximo 33,4 ms; sin tareas largas observadas |

No usar esos valores como SLA. La prueba de scroll no midió FPS presentados ni un dispositivo físico, y no representa el primer recorrido con una conexión lenta.

### Accesibilidad sin cambiar el diseño normal

- Mantener encabezados, etiquetas de formulario, botones y foco visible.
- Retirar de la navegación por teclado y del árbol accesible las capas interactivas ocultas. `opacity: 0` y `pointer-events: none` no bastan.
- Restaurar foco al salir del configurador y ofrecer controles de giro por teclado con nombres accesibles.
- Respetar `prefers-reduced-motion` en toda la experiencia, no únicamente en los enlaces de navegación. Proponer una secuencia de vistas estáticas por sección, sin giro inercial, barridos ni humo automático. Marcar este modo como mejora respecto al original.
- Mantener el contenido legible si una animación o un recurso falla; mostrar una alternativa estática y permitir navegar entre secciones.
- Conservar el aviso de formulario demostrativo y no transmitir datos a terceros.

Las mejoras de accesibilidad y recuperación de errores no autorizan un rediseño de la experiencia normal. Registrar por separado cualquier diferencia intencional.

## 8. Fases y avance de ejecución

Las casillas de implementación marcadas corresponden a código revisado y compilado. Las comprobaciones de comportamiento y fidelidad permanecen separadas: ninguna fase que dependa de navegador se considera aceptada todavía. El informe de validación recoge la evidencia disponible.

### Fase 0 — Preparación ya realizada

- [x] Conservar el análisis y las fuentes originales dentro de `docs/referencia/blackline/`.
- [x] Conservar capturas, trazas y configuración completa de secuencias.
- [x] Identificar skills y su disponibilidad local.
- [x] Separar acuerdos del usuario, supuestos y cuestiones aún no verificadas.

### Fase 1 — Recursos y referencia reproducible

- [x] Leer el plan, los índices y las funciones originales relacionadas con la implementación.
- [x] Revisar el workspace y adoptar el sitio independiente sin aplicación anfitriona.
- [x] Preparar el script de adquisición y el manifiesto de recursos sin modificar los originales.
- [x] Descargar los 67 recursos para todos los perfiles.
- [x] Validar SHA-256, longitudes, particiones y decodificar 4.166 imágenes WebP sin errores.
- [ ] Preparar puntos de comparación con viewport, progreso, estado, vehículo, color, orientación y tiempo del vídeo fijos.

**Salida:** inventario completo de los recursos necesarios y puntos de referencia reproducibles. Ningún recurso visual de la app depende del dominio del estudio durante la ejecución normal.

### Fase 2 — Base de la SPA y primera pantalla

- [x] Crear la SPA con Vite + TypeScript.
- [x] Añadir lockfile y scripts; comprobar la compilación con Node 24.21.0.
- [x] Montar HTML/CSS, contenido, fuente, navegación y composición responsive desde la referencia.
- [x] Comprobar las rutas compiladas en `/` y `/blackline/`, incluido CSS y Worker.
- [x] Implementar montaje/destrucción y alternativa estática.
- [ ] Verificar primera pantalla y rutas en un servidor HTTP real.

**Salida:** primera pantalla fiel a las referencias en ambos formatos; typecheck y build correctos. La interfaz aparece sin esperar todo el material cinematográfico.

### Fase 3 — Motor y recorrido completo con fidelidad inicial

- [x] Implementar lectura de paquetes, decodificación, caché y renderer con una única autoridad de progreso.
- [x] Portar `uOf`, `at`, pausas, suavizado, cues y datos de composición; comprobar conversiones con pruebas unitarias.
- [ ] Reproducir el recorrido completo hacia delante y hacia atrás, incluyendo transiciones de cámara y plano luminoso.
- [x] Integrar capas estáticas y el bucle de humo con las condiciones del guion original.
- [x] Implementar navegación por secciones, Clean it y cancelación por entrada del usuario.
- [x] Comprobar el protocolo `206` inválido y el fallback `200` deduplicado con respuestas simuladas.
- [ ] Comprobar `206`; si el servidor de desarrollo no lo soporta, usar el fallback deduplicado y registrar la diferencia antes de evaluar transferencia.
- [ ] Capturar una primera baseline local de fidelidad y rendimiento antes de cambiar agresivamente la política de carga.

**Salida:** todo el relato existe y corresponde a la referencia; no hay escenas provisionales ni huecos ocultos con imágenes ajenas. Las diferencias conocidas están registradas.

### Fase 4 — Configuradores completos

- [x] Implementar estados `go`, `bay`, `unspin` y `back` para coche y moto.
- [x] Implementar giro circular, inercia, gestos, captura/cancelación y retorno al ángulo de referencia.
- [x] Implementar los cuatro colores, el barrido y el retorno al azul durante el giro.
- [x] Implementar restauración de escena, scroll y foco tras botón, Escape o salida por el exterior.
- [ ] Validar clics repetidos, selección rápida de colores y salida durante una operación asíncrona.
- [ ] Repetir la comprobación en orientación vertical con controles táctiles y de teclado.

**Salida:** ambos configuradores funcionan de principio a fin y no dejan bloqueado el scroll ni muestran un color/vehículo incorrecto por una respuesta tardía.

### Fase 5 — Optimización y recuperación

- [x] Implementar prioridades, ventanas de progreso e intención de uso para la carga.
- [x] Aplicar presupuestos a cachés y concurrencia; cerrar bitmaps al expulsarlos. Limitar la ventana para que quepa en memoria también en alta resolución.
- [x] Seleccionar perfiles por dimensiones, memoria, puntero y ahorro de datos; conservar los recortes originales.
- [x] Deduplicar peticiones y decodificaciones; cancelar al destruir y cerrar resultados tardíos u obsoletos.
- [x] Implementar pausa, cambios de orientación, recuperación de contexto, alternativa sin Worker y vista estática.
- [ ] Pausar/reanudar correctamente tras inactividad, pestaña oculta y cambios de orientación.
- [ ] Manejar red lenta, fallo de paquetes, Worker no disponible y pérdida/restauración del contexto de dibujo.
- [ ] Comparar antes/después manteniendo iguales los recorridos y las condiciones de medición.

**Salida:** el resultado mantiene fidelidad y mejora transferencia o memoria de forma medida. Documentar cualquier presupuesto que siga pendiente; no declararlo cumplido solo por tener un límite en el código.

### Fase 6 — Accesibilidad y validación final

- [x] Implementar movimiento reducido y alternativa estática.
- [x] Revisar en código teclado, capas ocultas, foco y formulario demo; impedir envío sin inicialización del controlador.
- [x] Ejecutar typecheck, 10 pruebas unitarias, comprobación de recursos y build.
- [x] Corregir el receptor de `fetch` y verificar frames de alta calidad en Chromium: escritorio, DPR 2, móvil emulado y alternativa sin Worker; comparar píxeles con el original en frames 28/90.
- [x] Preparar y tipar la suite Playwright; registrar 12 casos sin ejecutarlos.
- [ ] Ejecutar las pruebas Playwright y revisar accesibilidad en navegador.
- [ ] Realizar comparación visual de los puntos de referencia en escritorio y móvil.
- [ ] Comprobar perfiles de carga con caché fría y caliente, scroll, configuradores y diez ciclos de entrada/salida.
- [ ] Validar en Safari de iPhone y Android físicos cuando estén disponibles; marcarlo como pendiente si no se puede ejecutar.
- [x] Completar `docs/validacion-blackline.md` con resultados, diferencias intencionales y límites.
- [x] Añadir instalación, comandos y ejecución local al README.

**Salida:** réplica revisable localmente, recursos propios, checks ejecutados y resultados reproducibles. Ningún despliegue forma parte de esta salida.

## 9. Estrategia de verificación

### Pruebas acotadas que aportan valor

Evitar tests que solo repitan la implementación o snapshots de todo el DOM. Priorizar:

1. **Timeline:** inversa y límites de las tres pausas; navegación a destinos y retorno de progreso.
2. **Paquetes:** archivo truncado, IDs no consecutivos, offsets en cambio de partición y respuesta `200` frente a `206` sin descargas duplicadas.
3. **Concurrencia:** un resultado tardío no cambia vehículo/color ni repuebla caché después de destruir el motor.
4. **Estados:** entrada, giro, elección desde otro ángulo, salida y restauración de scroll/foco; pointercancel.
5. **Recursos:** evicción con liberación y destrucción idempotente.
6. **Integración de navegador:** recorrido en ambos sentidos, Clean it, navegación, ambos configuradores y formulario demo.

### Comparación visual

Puntos mínimos en ambos formatos, usando la referencia congelada:

| Captura | Estado a reproducir |
| --- | --- |
| `desktop-hero.png`, `mobile-01-hero.png` | Inicio, fotograma 0 |
| `02-wash.png`, `mobile-02-wash.png` | Fotograma 60 |
| `03-polish.png` | Fotograma 120, `h = 0,5` |
| `04-bike.png`, `mobile-03-bike.png` | Fotograma 167 |
| `05-coating.png`, `mobile-04-coat.png` | Fotograma 264, `h = 0,5` |
| `06-light.png`, `mobile-05-light.png` | Fotograma 333 |
| `07-wrap.png`, `mobile-06-wrap.png` | Fotograma 408, pausa aproximadamente `h = 0,28` |
| `08-book.png`, `mobile-07-book.png` | Final, `u = 506` |
| `09-car-bay.png` | Coche, vista inicial del configurador, azul |
| `10-car-red.png` | Coche rojo, barrido completado |
| `11-car-rotation.png` | Giro del coche; captura orientativa, ángulo no congelado |
| `12-bike-bay.png`, `mobile-08-bike.png` | Moto, vista inicial del configurador |

Para comparaciones automatizadas, regenerar referencia y réplica con el mismo estado determinista. Esperar fuente, decodificación y estabilización del progreso. Fijar el vídeo al mismo instante o enmascarar únicamente su zona dinámica. No ocultar diferencias de vehículo, encuadre o texto con una tolerancia global elevada.

Puede exponerse un adaptador de depuración solo en desarrollo para fijar progreso/estado y consultar estadísticas. No incluir paneles técnicos en la experiencia publicada ni APIs de diagnóstico accesibles por defecto en producción.

Comprobar además 360 × 800, 768 × 1024, 1920 × 1080, una pantalla panorámica y cambio de orientación. Estas dimensiones amplían cobertura; no se ha capturado todavía el original en todas ellas.

### Evaluación de rendimiento

- Medir sobre build de producción con preview, indicando navegador, dispositivo, viewport, DPR, servidor, red, CPU y estado de caché.
- Repetir al menos tres cargas frías y tres calientes por perfil; conservar los resultados, no solo la mejor ejecución.
- Separar cuatro escenarios: primera pantalla, primer scroll todavía cargando, scroll con recursos cargados y configurador.
- Registrar bytes transferidos por tipo/secuencia, tiempo hasta primer escenario visible, disponibilidad del frame solicitado, fallback de calidad, duración de frames y tareas largas.
- Para caché: bytes comprimidos retenidos y bitmaps estimados por dimensiones; indicar qué parte de la memoria no puede observarse o medirse de forma fiable.
- Para transferencia: comprobar que los giros no usados no se descargan completos y que un fallback `200` no multiplica el tráfico.
- Revisar diez ciclos de apertura/giro/color/cierre y un desmontaje/remontaje. Registrar acumulación de recursos, no exigir que el heap del navegador vuelva a un número idéntico inmediatamente.
- No presentar un resultado emulado como evidencia de un teléfono físico ni una métrica de RAF como FPS presentados.

## 10. Registro de decisiones y diferencias

Decisiones aplicadas y límites actuales:

| ID | Decisión o diferencia | Estado |
| --- | --- | --- |
| D01 | Recursos originales autorizados | Confirmado por el usuario |
| D02 | Escritorio y móvil con calidad adaptativa | Confirmado por el usuario |
| D03 | Sitio independiente, Vite + TypeScript nativo | Implementado al continuar el plan por encargo del usuario |
| D04 | Motor separado del framework | Implementado con constructor/destructor propios |
| D05 | Secuencias originales, motor nativo y Canvas 2D | Implementado; GSAP y WebGL no se incorporaron |
| D06 | Formulario demo y giro azul como el original | Alcance de réplica, sin ampliaciones solicitadas |
| D07 | Movimiento reducido, foco y cambio de orientación sin recarga | Implementados; comprobación de interacción pendiente |
| D08 | Publicación y servicios externos | Fuera de esta ejecución local |
| D09 | Ejecutor | Codex continúa por instrucción del usuario; Kiro deja de ser el ejecutor previsto |
| D10 | Validación sin servidor | Rechazo `EPERM` al abrir localhost incluso tras autorización; usuario solicita terminar las comprobaciones disponibles |
| D11 | Pérdida de detalle de la réplica | Corregido `fetch` sin receptor global en RangeClient; validación posterior con servidor existente y Chrome DevTools MCP, documentada con hashes de píxeles |

## 11. Próxima etapa de validación

La aplicación ya está implementada. Continuar desde el informe, sin reconstruir la base:

1. En un entorno que permita localhost, ejecutar la SPA y la suite Playwright.
2. Congelar progreso, orientación y tiempo del vídeo en los puntos de la sección 9; comparar con la referencia y corregir diferencias.
3. Medir transferencia, tiempos de frame y memoria por escenario, incluidos diez ciclos de configurador.
4. Verificar Safari de iPhone y Android físicos y actualizar el informe con evidencia.

Las marcas de desarrollo de `window.__BLACKLINE__` permiten inspeccionar `stats()`, `seek(unidad)`, `enter(vehículo)`, `leave()` y `remount()`. Solo existen en desarrollo o en build de pruebas; el build normal las elimina. La marca `blackline:firstSceneReady` no equivale a LCP ni a la carga completa del recorrido.

## 12. Documentación técnica de apoyo

- [Vite: guía y build](https://vite.dev/guide/).
- [HTTP Range y respuestas parciales](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests).
- [createImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap).
- [Costes de renderizado y animación](https://web.dev/articles/rendering-performance).
- [Core Web Vitals y sus umbrales](https://web.dev/articles/vitals).
- [Playwright: comparación visual](https://playwright.dev/docs/test-snapshots).
- [GSAP ScrollTrigger, si se incorpora](https://gsap.com/docs/v3/Plugins/ScrollTrigger/).
- [React useRef, si se incorpora React](https://react.dev/reference/react/useRef).
- [Vue: rendimiento, si se incorpora Vue](https://vuejs.org/guide/best-practices/performance.html).
