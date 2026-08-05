# walmart_gondola

Página estática (sin backend, sin build step) usada por promotoras/empleados de
tienda para subir fotos de la góndola de Walmart (papas Marco Polo y Lay's).
Cada foto se sube a Supabase Storage y se registra en la tabla
`imagenes_gondola`. Desde esta integración, además se corre detección de
productos sobre cada foto usando un Workflow de Roboflow.

Los instructivos para el personal de tienda están en
`instructivo_gondola_walmart.pdf` / `instructivo_simple.pdf` — este README es
documentación de desarrollo, no reemplaza esos instructivos.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | La app: selección de sala, carga de fotos, subida a Supabase, y ahora la detección de productos vía Roboflow. |
| `roboflow-client.js` | Cliente para el Workflow de Roboflow. Expone `window.RoboflowGondola.runGondolaWorkflow`. |
| `config.js` | Tu API key real de Roboflow. **No se sube a git** (ver `.gitignore`). No existe en el repo hasta que lo creás vos. |
| `config.example.js` | Template de `config.js`, sin secretos — copiarlo y completar la key. |
| `test-roboflow-client.html` | Smoke test manual del cliente de Roboflow (llamada directa, sin proxy). |
| `procesar-imagenes.html` | Plataforma local: elegís/arrastrás varias fotos, se procesan contra el modelo (sin subirlas a Supabase) y se muestran las detecciones dibujadas sobre cada foto + un resumen por clase. Solo local, no se sube al repo. Usa `proxy_roboflow.py` (ver abajo). |
| `procesar-imagenes-marco-polo.html` | Igual que la anterior, pero solo muestra detecciones `mp_amarilla`/`mp_rustica`. Solo local. |
| `proxy_roboflow.py` | Proxy local (solo librería estándar de Python) para pruebas antes de pushear. Necesario porque el fetch directo desde navegadores reales falla — ver "Problema conocido" abajo. |
| `iniciar_plataforma.bat` | Doble click para levantar el servidor de archivos + el proxy local y abrir `procesar-imagenes.html`, todo junto. |
| `api/infer.js` | Función serverless de Vercel — el proxy real de producción. Corre server-side, con la key como variable de entorno (nunca llega al navegador). `index.html` le pega a esto por defecto. |

## Setup

**Para producción (Vercel):** agregar `ROBOFLOW_API_KEY` como variable de
entorno del proyecto — Vercel dashboard → tu proyecto → **Settings →
Environment Variables** → Name: `ROBOFLOW_API_KEY`, Value: tu API key
**privada** de Roboflow (Settings > API Keys en app.roboflow.com — no la
"Publishable Key": esa da 401 en este endpoint). Marcá Production (y Preview
si querés probar en preview deploys) → **Save**. Si el proyecto ya estaba
deployado, hace falta un **redeploy** para que la función la lea (Deployments
→ ⋯ → Redeploy).

**Para probar local antes de pushear:**
1. Copiar `config.example.js` a `config.js`.
2. Dejar `window.ROBOFLOW_PROXY_URL` apuntando a `http://localhost:8744/infer`
   (ya viene así) y completar `window.ROBOFLOW_API_KEY` con tu key privada
   (la usa `proxy_roboflow.py`, no el navegador).
3. Levantar `iniciar_plataforma.bat` (o los dos servidores a mano, ver abajo)
   y abrir `http://localhost:8743/index.html`.

## Usar la plataforma de procesamiento local (`procesar-imagenes.html`)

Esta es la herramienta para subir fotos y ver qué detecta el modelo, sin
pasar por Supabase ni por la app de la góndola. Necesita dos procesos
corriendo en tu máquina (dejalos abiertos mientras la usás):

```powershell
# Terminal 1 — sirve los archivos estáticos
cd "C:\Users\ndorfer\OneDrive - ICB\Escritorio\walmart_gondola"
py -m http.server 8743

# Terminal 2 — proxy hacia Roboflow (necesita ROBOFLOW_API_KEY en el entorno)
cd "C:\Users\ndorfer\OneDrive - ICB\Escritorio\walmart_gondola"
py proxy_roboflow.py
```

Con ambos corriendo, abrí `http://localhost:8743/procesar-imagenes.html` en
cualquier navegador, elegí o arrastrá fotos, y tocá "Procesar imágenes".

### Problema conocido: llamada directa desde el navegador falla

Al llamar al workflow directo con `fetch()` desde un navegador real (no
`config.js`/`proxy_roboflow.py`), el request falla con `TypeError: Failed to
fetch` de forma reproducible — probado en Chrome, Edge, modo Incógnito, wifi
corporativo y datos móviles. El mismo request exacto (misma URL, mismo body,
misma key) funciona siempre desde scripts (PowerShell, este proxy, la
herramienta `workflows_run` del MCP). CORS no es el problema: el preflight
`OPTIONS` responde bien y `GET`/`POST` a la raíz del dominio funcionan; solo
falla la ruta específica `/workspace/workflows/workflow-id` llamada desde un
navegador real. Reportado al equipo de Roboflow (vía `meta_feedback_send`,
2026-08-05) para que revisen logs de Cloudflare/WAF de ese lado.

La solución en todos lados es la misma: la llamada la hace un proceso
server-side, no el navegador. Local, eso es `proxy_roboflow.py`
(`http://localhost:8744/infer`). En producción, es `api/infer.js` — una
función serverless de Vercel en el mismo dominio (`/api/infer`).
`roboflow-client.js` usa `/api/infer` por defecto; `config.js` (solo local,
gitignored) lo pisa por `http://localhost:8744/infer` para probar antes de
pushear.

## Integración con Roboflow

- **Workspace:** `ndorfer-icb-cl`
- **Workflow:** `walmart-gondola-vwalmart-gondola-2-yolo11n-t1-logic-2` (modelo
  de detección `walmart-gondola-2-yolo11n-t1`)
- **Endpoint:** `POST https://serverless.roboflow.com/ndorfer-icb-cl/workflows/walmart-gondola-vwalmart-gondola-2-yolo11n-t1-logic-2`
- **Clases detectadas:** `lays_amarillas`, `mp_amarilla`, `lays_artesanas`,
  `mp_rustica`, `lays_sabores`, `mp_sabores`, `no_clasificado`, `icb`,
  `walmart-gondola`, `inferno`

### Uso

```js
const resultado = await window.RoboflowGondola.runGondolaWorkflow(imageInput);
// imageInput: URL https:// pública, o un File/Blob (foto local)

resultado.imageWidth;   // number | null
resultado.imageHeight;  // number | null
resultado.detections;   // [{ class, confidence, x, y, width, height }, ...]
```

`x`/`y` son el centro del bounding box; `width`/`height` sus dimensiones en
píxeles de la imagen original. El workflow no expone salidas de imagen
(sin visualización) — solo estas detecciones en JSON.

En `index.html`, después de subir cada foto a Supabase se llama a
`runGondolaWorkflow` con la URL pública ya subida, y el conteo de
detecciones se suma al toast final (`✅ N foto(s) subida(s) · M producto(s)
detectado(s)`). Si la detección falla, la foto queda guardada igual — el
error solo se loguea en consola, no bloquea la subida.

### Cámara con guía de encuadre

El botón "📷 Tomar foto" en `index.html` abre la cámara dentro de la página
(`getUserMedia`, no el selector nativo del celular) y dibuja un recuadro guía
con la proporción real de la góndola (120cm ancho x 175cm alto ≈ 0.69:1)
para que la foto quede encuadrada de forma consistente. Si el navegador no
da permiso de cámara o no la soporta, cae automáticamente al selector nativo
(`<input type="file" capture="environment">`) — no rompe el flujo.

### Manejo de errores

`runGondolaWorkflow` reintenta automáticamente (hasta 2 veces, con backoff)
errores de red, timeout (20s) y respuestas 5xx. Errores 4xx (key inválida,
input inválido) fallan de inmediato sin reintentar. Todos los errores se
lanzan como `RoboflowGondola.RoboflowWorkflowError`.

## Seguridad de la API key

**En producción (`index.html` deployado en Vercel), la key ya NO viaja al
navegador.** Vive como variable de entorno de Vercel y la usa `api/infer.js`
server-side — quien abra el código fuente de la página no ve la key en
ningún lado.

**Para pruebas locales**, `config.js` (gitignored, nunca se sube) sigue
teniendo la key real, usada por `proxy_roboflow.py` — mismo esquema, solo
que el "servidor" es tu propia máquina en vez de Vercel.

Dato histórico (ya no aplica, pero queda documentado): antes de tener el
proxy, la integración llamaba a Roboflow directo desde el navegador con la
key embebida en `config.js`. En ese momento se usó una key **privada de
acceso completo** (no una key con scope acotado) — si en algún momento se
vuelve a necesitar exponer una key en el cliente, revisar si el plan de
Roboflow tiene **Advanced API Keys** para generar una con scope `model:infer`
únicamente en vez de acceso completo. La **publishable key**
(`rf_<workspaceId>`) no sirve para este endpoint — se probó y devuelve 401.

## Smoke test

Abrir `test-roboflow-client.html` en el navegador. Corre
`runGondolaWorkflow` contra una foto real de muestra del dataset y muestra
`PASS` (con el conteo de detecciones) o `FAIL` (con el motivo) en pantalla y
en la consola del navegador.
