const path = require("path");
const fs = require("fs");
// Única carga de variables de entorno: backend/src/.env y, si no existe, la raíz del backend.
const rutaEnv = path.resolve(__dirname, ".env");
require("dotenv").config(fs.existsSync(rutaEnv) ? { path: rutaEnv } : {});

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
require('./config/supabasePrivado').validarConfiguracionPrivada();
const { trustProxy } = require("./config/entorno");

const routes = require("./routes/index");
const { errorMiddleware } = require("./middlewares/error.middleware");
const {
  iniciarCronActualizacionEstados,
} = require("./jobs/actualizarEstadosAcademicos");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", trustProxy());

const corsOrigin = (
  process.env.VERCEL_API_URL || "http://localhost:5173"
).replace(/\/+$/, "");

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    exito: false,
    mensaje: "Demasiadas solicitudes desde esta IP, intente nuevamente más tarde.",
  },
});

app.use(
  helmet({
    // HSTS de 2 años, subdominios y apto para la lista de precarga (CWE-319).
    strictTransportSecurity: { maxAge: 63072000, includeSubDomains: true, preload: true },
  }),
);
// Las respuestas de la API son específicas de cada usuario: ningún navegador,
// proxy o CDN (Cloudflare/Render) debe almacenarlas ni servirlas desde caché (CWE-525).
app.use("/api", (req, res, next) => {
  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    Pragma: "no-cache",
    Expires: "0",
  });
  next();
});
app.use(require('./middlewares/auditoria.middleware').auditoriaMiddleware);
app.use(express.json({ limit: "100kb" }));
app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
    exposedHeaders: ['X-Request-Id'],
  }),
);

app.get("/", (req, res) => {
  res.json({
    message: "Backend funcionando (localhost)",
  });
});

// Documentación OpenAPI / Swagger UI. Deshabilitada en producción salvo API_DOCS_ENABLED=true.
const docsHabilitadas =
  process.env.API_DOCS_ENABLED === "true" ||
  (process.env.API_DOCS_ENABLED !== "false" && process.env.NODE_ENV !== "production");
if (docsHabilitadas) {
  const swaggerUi = require("swagger-ui-express");
  const { construirEspecificacion } = require("./docs/openapi");
  const especificacion = construirEspecificacion();
  app.get("/api-docs/openapi.json", apiLimiter, (req, res) => res.json(especificacion));
  app.use(
    "/api-docs",
    apiLimiter,
    swaggerUi.serve,
    swaggerUi.setup(especificacion, {
      customSiteTitle: "API Sistema de Inscripción - Docs",
      swaggerOptions: { persistAuthorization: true },
    }),
  );
}

app.use("/api", apiLimiter, routes);

app.use(errorMiddleware);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
  console.log(`API disponible en: http://localhost:${PORT}/api`);
  iniciarCronActualizacionEstados();
  void require('./services/eventos.service').registrarEvento('APLICACION_INICIADA', { origen: 'servidor', actorCi: null });
  const purgar = async () => {
    try {
      const { error } = await require('./config/supabasePrivado').obtenerClientePrivado().rpc('purgar_registro_evento');
      if (error) throw new Error('Retención no disponible');
    } catch { console.error('[auditoria] No se pudo aplicar la retención.'); }
  };
  void purgar();
  setInterval(purgar, 24 * 60 * 60 * 1000).unref();
});
