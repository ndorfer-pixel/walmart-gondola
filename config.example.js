// Copiar este archivo a config.js y completar con tu API key real de Roboflow.
// config.js no se sube a git (ver .gitignore) — ahí vive la key real.
//
// Esta es una API key PRIVADA de Roboflow (Settings > API Keys), no la
// "Publishable Key". La publishable key no está autorizada para ejecutar
// este workflow serverless (probado: devuelve 401 "not authorized for
// serverless inference").
//
// Si tu plan tiene "Advanced API Keys", usá una key con scope limitado a
// model:infer en vez de una key de acceso completo — reduce el daño si esta
// key llega a filtrarse desde el navegador.
window.ROBOFLOW_API_KEY = "TU_API_KEY_PRIVADA_AQUI";
