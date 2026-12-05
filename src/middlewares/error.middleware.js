const { esEntornoDesarrollo } = require("../config/entorno");
const { mensajeErrorHttp, registrarErrorInterno, mensajePublico, limpiarErrorPublico } = require('../utils/erroresSeguros');

function errorMiddleware(err, req, res, next) {
  if (res.headersSent) return next(err);

  const esProduccion = !esEntornoDesarrollo();
  const candidato = Number(err?.status || err?.statusCode);
  let status = Number.isInteger(candidato) && candidato >= 400 && candidato <= 599 ? candidato : 500;
  let message;
  let data = null;

  if (err?.type === 'entity.parse.failed') {
    status = 400;
    message = 'El cuerpo de la solicitud debe ser JSON válido';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    message = 'La solicitud supera el tamaño permitido';
  } else if (status >= 500) {
    registrarErrorInterno(err);
    message = esProduccion ? mensajeErrorHttp(status) : (err?.message || mensajeErrorHttp(status));
  } else {
    message = mensajePublico(err?.message, 'Solicitud no válida');
  }

  const detallesTecnicos = err?.details || err?.hint || err?.code
    ? {
        details: err.details || null,
        hint: err.hint || null,
        code: err.code || null,
      }
    : null;
  data = esProduccion && status >= 500
    ? null
    : limpiarErrorPublico(err?.data ?? err?.errors ?? (esProduccion ? null : detallesTecnicos));

  return res.status(status).json({
    success: false,
    message,
    data,
  });
}

module.exports = { errorMiddleware };
