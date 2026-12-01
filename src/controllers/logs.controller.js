const servicio = require('../services/logs.service');
function fallo(error, req, res) {
  const status = [400, 404].includes(error.status) ? error.status : 503;
  const mensaje = status === 400 ? 'Filtros o identificador inválidos' : status === 404 ? 'Registro no encontrado' : 'No se pudieron consultar los registros';
  return res.status(status).json({ exito: false, mensaje, correlacion_id: req.correlacionId });
}
async function listar(req, res) {
  try { res.json({ exito: true, mensaje: 'Registros obtenidos', data: await servicio.listar(req.query) }); }
  catch (error) { fallo(error, req, res); }
}
async function detalle(req, res) {
  try { res.json({ exito: true, mensaje: 'Registro obtenido', data: await servicio.detalle(req.params.id) }); }
  catch (error) { fallo(error, req, res); }
}
module.exports = { listar, detalle };
