const { esEntornoDesarrollo } = require("../config/entorno");

function errorMiddleware(err, req, res, next) {
  console.error("❌ ERROR:", err);

  // Falla segura: los detalles solo se exponen en desarrollo explícito.
  // Se evalúa en cada llamada para respetar el NODE_ENV vigente.
  const esProduccion = !esEntornoDesarrollo();
  const status = err.status || err.statusCode || 500;

  // Fuera de desarrollo no exponer detalles internos de base de datos ni mensajes técnicos 5xx
  const data = esProduccion
    ? null
    : (err.data ??
      err.errors ??
      (err.details || err.hint || err.code
        ? {
            details: err.details || null,
            hint: err.hint || null,
            code: err.code || null,
          }
        : null));

  const message =
    esProduccion && status >= 500
      ? "Error interno del servidor"
      : err.message || "Error interno";

  return res.status(status).json({
    success: false,
    message,
    data,
  });
}

module.exports = { errorMiddleware };
