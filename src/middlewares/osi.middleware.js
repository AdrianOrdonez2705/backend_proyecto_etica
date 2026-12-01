const { puedeConsultarLogs } = require('../services/osi.service');
async function verificarOSI(req, res, next) {
  try {
    if (!await puedeConsultarLogs(req.usuario)) return res.status(403).json({ exito: false, mensaje: 'Acceso exclusivo de seguridad' });
    next();
  } catch {
    res.status(503).json({ exito: false, mensaje: 'No se pudo verificar el acceso', correlacion_id: req.correlacionId });
  }
}
module.exports = { verificarOSI };
