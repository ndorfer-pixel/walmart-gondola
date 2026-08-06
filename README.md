# walmart_gondola

## Qué es esto

App para que promotoras/empleados de tienda registren el estado de la
góndola de Walmart (papas Marco Polo y Lay's): sacan o suben fotos, un
modelo de Roboflow cuenta cuántos productos de cada tipo aparecen ("caras"
visibles en el estante), revisan el resultado, y recién ahí se guarda todo
en Supabase — la foto en Storage, el conteo por producto en la base de
datos.

Los instructivos para el personal de tienda (cómo usar la app, sin detalle
técnico) están en `instructivo_gondola_walmart.pdf` / `instructivo_simple.pdf`.
Este README es documentación de desarrollo.

Repo: [github.com/ndorfer-pixel/walmart-gondola](https://github.com/ndorfer-pixel/walmart-gondola)
(público) · Producción: Vercel, deploy automático en cada push a `main`.

## Arquitectura

Página estática — sin backend propio, sin build step, sin framework. Todo
HTML/CSS/JS plano en `index.html`. Dos servicios externos:

- **Roboflow** — el modelo de detección de productos (workflow serverless).
- **Supabase** — Storage (las fotos) + Postgres (los metadatos/conteos).

```
Usuario (celular/compu)
   │
   │ 1. elige sala, saca/sube fotos
   ▼
index.html (navegador)
   │
   │ 2. por cada foto: redimensiona (máx. 1600px) y la manda a detectar
   ▼
/api/infer  (función serverless de Vercel)
   │
   │ 3. agrega la API key (variable de entorno, nunca en el navegador) y llama a Roboflow
   ▼
Roboflow  →  devuelve detecciones (clase + posición de cada producto)
   │
   │ 4. index.html dibuja los recuadros sobre la foto + cuenta por clase
   │    el usuario revisa y toca "Confirmar y guardar"
   ▼
Supabase Storage (foto original, sin redimensionar)
Supabase Postgres (fila con sala, url, y un conteo por producto)
```

El paso 2/3 (mandar la foto al modelo) pasa por un proxy propio en vez de
llamar a Roboflow directo desde el navegador — ver "Por qué existe
`api/infer.js`" más abajo, es la parte menos obvia de todo el proyecto.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | La app completa: sala, cámara con guía de encuadre, detección automática al elegir/sacar cada foto, revisión con etiquetado dibujado, confirmar y guardar. |
| `roboflow-client.js` | Cliente para el Workflow de Roboflow. Expone `window.RoboflowGondola.runGondolaWorkflow`. |
| `api/infer.js` | Función serverless de Vercel — el proxy de producción hacia Roboflow. La API key vive ahí como variable de entorno, nunca llega al navegador. `index.html` le pega a esto por defecto (`/api/infer`). |
| `config.js` | Solo para desarrollo local: apunta al proxy local (`proxy_roboflow.py`) en vez de `/api/infer`. **No se sube a git** (ver `.gitignore`) — no existe en el repo hasta que lo creás vos. |
| `config.example.js` | Template de `config.js`, sin secretos. |
| `proxy_roboflow.py` | Proxy local (solo librería estándar de Python), equivalente a `api/infer.js` pero para probar antes de pushear. |
| `iniciar_plataforma.bat` | Doble click para levantar el servidor de archivos + el proxy local y abrir `procesar-imagenes.html`, todo junto. |
| `procesar-imagenes.html` | Herramienta local para revisar cómo detecta el modelo sobre fotos sueltas, sin pasar por Supabase. Solo local, no se sube al repo. |
| `procesar-imagenes-marco-polo.html` | Igual que la anterior, pero solo muestra detecciones `mp_amarilla`/`mp_rustica`. Solo local. |
| `test-roboflow-client.html` | Smoke test manual del cliente de Roboflow. Solo local. |

## El flujo completo (`index.html`)

1. **Elegir sala** — buscador con autocompletado sobre `SALAS_LIST` (todas
   las salas de Walmart Chile, hardcodeadas en el HTML).
2. **Agregar fotos** — desde galería, o con "Tomar foto" (cámara dentro de
   la página, con un recuadro guía de 120cm × 175cm, la proporción real de
   la góndola — ver "Cámara" abajo).
3. **Detección automática** — apenas se agrega una foto (no hace falta
   tocar ningún botón), se manda una copia redimensionada (máx. 1600px de
   lado) a `/api/infer`, y el resultado se dibuja sobre la foto: un
   recuadro de color por producto detectado + una lista con el conteo por
   clase. Esto pasa en paralelo para todas las fotos que se van agregando.
4. **Revisar** — cada foto muestra su estado (procesando / ✅ N productos /
   ❌ error) y se puede tocar la miniatura para verla en grande con zoom
   (rueda del mouse, arrastrar, doble click para resetear). Se puede quitar
   cualquier foto de la lista antes de guardar.
5. **Confirmar y guardar** — el botón se habilita solo cuando hay sala
   elegida y ninguna foto sigue "procesando". Al tocarlo: cada foto
   **original** (sin redimensionar) se sube a Supabase Storage, y se
   inserta una fila en `imagenes_gondola` con el conteo de productos ya
   calculado (no se vuelve a llamar al detector en este paso).

## Modelo de datos (Supabase, tabla `imagenes_gondola`)

| Columna | Tipo | Qué guarda |
|---|---|---|
| `id` | uuid | PK, autogenerado |
| `fecha_subida` | timestamp | autogenerado |
| `sala` | text | nombre de la sala elegida |
| `url_imagen` | text | URL pública en Supabase Storage (foto original, sin redimensionar) |
| `nombre_archivo` | text | nombre del archivo en Storage |
| `subido_por` | text | quién subió (campo preexistente, no lo llena esta integración) |
| `total_productos` | integer | suma de todas las detecciones en la foto |
| `icb` | integer | conteo de la clase `icb` |
| `lays_amarillas` | integer | conteo de `lays_amarillas` |
| `lays_artesanas` | integer | conteo de `lays_artesanas` |
| `lays_sabores` | integer | conteo de `lays_sabores` |
| `mp_amarilla` | integer | conteo de `mp_amarilla` |
| `mp_rustica` | integer | conteo de `mp_rustica` |
| `mp_sabores` | integer | conteo de `mp_sabores` |
| `no_clasificado` | integer | conteo de `no_clasificado` (el modelo detectó un producto pero no supo de cuál clase) |

Las columnas de conteo se agregaron el 2026-08-05 vía:

```sql
ALTER TABLE imagenes_gondola
  ADD COLUMN IF NOT EXISTS total_productos  integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS icb              integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lays_amarillas   integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lays_artesanas   integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lays_sabores     integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mp_amarilla      integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mp_rustica       integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mp_sabores       integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS no_clasificado   integer NOT NULL DEFAULT 0;
```

No se incluyeron `walmart-gondola` ni `inferno` (clases que el modelo puede
emitir en teoría pero que en la práctica tienen 0 ejemplos anotados en el
dataset — nunca aparecen en un resultado real).

Si en algún momento el modelo suma o cambia de nombre alguna clase, hay que
correr un `ALTER TABLE` igual que el de arriba para la clase nueva, y
agregarla a `CLASES_COLUMNAS` en `index.html`.

## Integración con Roboflow

- **Workspace:** `ndorfer-icb-cl`
- **Workflow:** `walmart-gondola-vwalmart-gondola-2-yolo11n-t1-logic-2` (modelo
  de detección `walmart-gondola-2-yolo11n-t1`)
- **Endpoint:** `POST https://serverless.roboflow.com/ndorfer-icb-cl/workflows/walmart-gondola-vwalmart-gondola-2-yolo11n-t1-logic-2`
- **Clases reales del modelo:** `icb`, `lays_amarillas`, `lays_artesanas`,
  `lays_sabores`, `mp_amarilla`, `mp_rustica`, `mp_sabores`, `no_clasificado`

### Uso de `runGondolaWorkflow`

```js
const resultado = await window.RoboflowGondola.runGondolaWorkflow(imageInput);
// imageInput: URL https:// pública, o un File/Blob

resultado.imageWidth;   // number | null
resultado.imageHeight;  // number | null
resultado.detections;   // [{ class, confidence, x, y, width, height }, ...]
```

`x`/`y` son el centro del bounding box; `width`/`height` sus dimensiones en
píxeles de la imagen que se mandó a detectar (no necesariamente la imagen
original — ver "Por qué se redimensiona" abajo). El workflow no expone
salidas de imagen (sin visualización) — solo estas detecciones en JSON.

Reintenta automáticamente (hasta 2 veces, con backoff) errores de red,
timeout (20s) y respuestas 5xx. Errores 4xx fallan de inmediato sin
reintentar. Todos los errores se lanzan como
`RoboflowGondola.RoboflowWorkflowError`.

### Por qué se redimensiona la foto antes de detectar

Las funciones serverless de Vercel rechazan requests de más de ~4.5MB
(`413 FUNCTION_PAYLOAD_TOO_LARGE`). Como la imagen se manda en base64 (infla
el tamaño ~33%), una foto de cámara de celular o de galería (fácil 3-5MB)
supera ese límite. `index.html` redimensiona una *copia* a máximo 1600px de
lado antes de mandarla a detectar (`redimensionarParaDeteccion`) — la foto
**original**, sin tocar, es la que termina en Supabase Storage. Esto bajó
una foto de prueba de 3.45MB a 0.38MB.

### Cámara con guía de encuadre

"📷 Tomar foto" abre la cámara dentro de la página (`getUserMedia`, no el
selector nativo del celular) y dibuja un recuadro guía con la proporción
real de la góndola (120cm ancho × 175cm alto ≈ 0.69:1), para que la foto
quede encuadrada de forma consistente entre distintas salas/promotoras. Si
el navegador no da permiso de cámara o no la soporta, cae automáticamente
al selector nativo (`<input type="file" capture="environment">`).

### Por qué existe `api/infer.js` (y `proxy_roboflow.py` en local)

Llamar al workflow directo con `fetch()` desde un navegador real (sin
proxy) falla con `TypeError: Failed to fetch` de forma reproducible —
probado en Chrome, Edge, modo Incógnito, wifi corporativo y datos móviles.
El mismo request exacto (misma URL, mismo body, misma key) funciona
siempre desde un script (PowerShell, un proxy Python, la herramienta
`workflows_run` del MCP de Roboflow). No es CORS: el preflight `OPTIONS`
responde bien, y `GET`/`POST` a la raíz del dominio funcionan — solo falla
la ruta específica `/workspace/workflows/workflow-id` llamada desde un
navegador real. Reportado al equipo de Roboflow (2026-08-05).

La solución en todos lados es la misma: la llamada la hace un proceso
server-side, no el navegador.
- **Producción:** `api/infer.js`, función serverless en el mismo dominio de
  Vercel (`/api/infer`). `roboflow-client.js` usa esta ruta por defecto.
- **Local:** `proxy_roboflow.py` (`http://localhost:8744/infer`). `config.js`
  (gitignored) pisa la ruta por defecto para apuntar ahí.

De yapa, este esquema saca la API key del navegador por completo — vive
solo como variable de entorno server-side.

## Setup

**Producción (Vercel):**
1. Vercel dashboard → tu proyecto → **Settings → Environment Variables**.
2. Agregar `ROBOFLOW_API_KEY` = tu API key **privada** de Roboflow (Settings
   > API Keys en app.roboflow.com — no la "Publishable Key", da 401 en este
   endpoint). Marcar **Production** → **Save**.
3. Si el proyecto ya estaba deployado, hace falta un **Redeploy** manual
   (Deployments → ⋯ → Redeploy) para que la función lea la variable nueva —
   o simplemente hacer push, que también dispara un deploy nuevo.

**Local (antes de pushear):**
1. Copiar `config.example.js` a `config.js` y completar
   `window.ROBOFLOW_API_KEY` con tu key privada (la usa `proxy_roboflow.py`,
   nunca el navegador). `window.ROBOFLOW_PROXY_URL` ya viene apuntando a
   `http://localhost:8744/infer`.
2. Doble click en `iniciar_plataforma.bat` (levanta ambos servidores y abre
   el navegador), o a mano:
   ```powershell
   # Terminal 1
   py -m http.server 8743
   # Terminal 2 (necesita ROBOFLOW_API_KEY en el entorno)
   py proxy_roboflow.py
   ```
3. Abrir `http://localhost:8743/index.html`.

**Deploy:** cualquier cambio en el repo local (`C:\Users\ndorfer\OneDrive -
ICB\Documentos\GitHub\walmart-gondola`) se sube con GitHub Desktop (commit +
push a `main`) — Vercel redeploya automático en cada push.

## Seguridad de la API key

En producción la key ya no viaja al navegador (ver `api/infer.js` arriba).
Antes de tener el proxy, se usaba una key **privada de acceso completo**
embebida en `config.js` del lado del cliente — si en algún momento se
vuelve a necesitar exponer una key en el navegador, revisar si el plan de
Roboflow tiene **Advanced API Keys** para generar una con scope
`model:infer` únicamente en vez de acceso completo (reduce el daño si se
filtra). La **publishable key** (`rf_<workspaceId>`) no sirve para este
endpoint — se probó y devuelve 401.

## Smoke test

Abrir `test-roboflow-client.html` en el navegador (con el proxy local
corriendo). Corre `runGondolaWorkflow` contra una foto real de muestra y
muestra `PASS` (con el conteo de detecciones) o `FAIL` (con el motivo).

## Problemas ya resueltos (referencia)

| Problema | Causa | Solución |
|---|---|---|
| `Failed to fetch` llamando a Roboflow directo desde el navegador | Desconocido del lado de Roboflow (reportado) — no es CORS ni la red del usuario | Proxy server-side (`api/infer.js` / `proxy_roboflow.py`) |
| `413 FUNCTION_PAYLOAD_TOO_LARGE` en `/api/infer` | Fotos grandes (3-5MB) + inflado de base64 superan el límite de ~4.5MB de Vercel | Redimensionar a máx. 1600px antes de detectar (`redimensionarParaDeteccion`) |
| Error de certificado SSL descargando/llamando a servicios externos desde PowerShell en la red de ICB | Certificado de inspección TLS de la red corporativa, no confiable para .NET/PowerShell | Usar el navegador (sí confía en el certificado) o datos móviles en vez de PowerShell |
