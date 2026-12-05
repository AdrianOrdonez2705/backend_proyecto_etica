const { mensajeErrorHttp, registrarErrorInterno, mensajePublico, limpiarErrorPublico } = require('../utils/erroresSeguros');

function errorMiddleware(err, req, res, next) {
  if (res.headersSent) return next(err);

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
    message = mensajeErrorHttp(status);
  } else {
    message = mensajePublico(err?.message, 'Solicitud no válida');
  }

  // Un error del parser puede contener el cuerpo recibido. Nunca devolverlo.
  if (status < 500 && !['entity.parse.failed', 'entity.too.large'].includes(err?.type)) {
    data = limpiarErrorPublico(err?.data ?? err?.errors ?? null);
  }

  return res.status(status).json({
    success: false,
    message,
    data,
  });
}

module.exports = { errorMiddleware };
