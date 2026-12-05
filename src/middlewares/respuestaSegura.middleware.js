const { mensajeErrorHttp, limpiarErrorPublico } = require('../utils/erroresSeguros');

function cuerpoErrorSeguro(cuerpo, status) {
  const mensaje = mensajeErrorHttp(status);
  const original = cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? cuerpo : {};
  const tiene = clave => Object.prototype.hasOwnProperty.call(original, clave);
  // Lista de campos permitidos: nunca propagar propiedades desconocidas de un 5xx.
  const espanol = tiene('exito') || tiene('mensaje') || tiene('errores');
  const seguro = espanol ? { exito: false, mensaje } : { success: false, message: mensaje };
  if (tiene('data')) seguro.data = null;
  if (tiene('errores')) seguro.errores = [mensaje];
  if (tiene('errors')) seguro.errors = [mensaje];
  if (tiene('error')) seguro.error = mensaje;
  return seguro;
}

function respuestaSeguraMiddleware(req, res, next) {
  const jsonOriginal = res.json;
  res.json = function jsonSeguro(cuerpo) {
    const status = this.statusCode;
    if (status >= 500 && status <= 599) cuerpo = cuerpoErrorSeguro(cuerpo, status);
    else if (status >= 400) cuerpo = limpiarErrorPublico(cuerpo);
    return jsonOriginal.call(this, cuerpo);
  };
  next();
}

module.exports = { respuestaSeguraMiddleware, cuerpoErrorSeguro };
