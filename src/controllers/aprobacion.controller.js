const aprobacionService = require("../services/aprobacion.service");

function responderError(res, error) {
  if (error.status === 503) {
    return res.status(503).json({ exito: false, mensaje: "No se pudo completar la operación auditada. Intenta nuevamente." });
  }
  if ([400, 403, 404, 409].includes(error.status)) {
    return res.status(error.status).json({ exito: false, mensaje: error.message, errores: [error.message] });
  }
  console.error("Error en aprobacion.controller:", error.message);
  return res.status(500).json({ exito: false, mensaje: "Error interno del servidor", errores: ["Error interno del servidor"] });
}

async function listar(req, res) {
  try {
    const data = await aprobacionService.listar(req.query.estado);
    return res.json({ exito: true, mensaje: "Solicitudes obtenidas", data, total: data.length });
  } catch (error) {
    return responderError(res, error);
  }
}

async function aprobar(req, res) {
  try {
    const data = await aprobacionService.aprobar(req.params.id, req.usuario.ci);
    return res.json({ exito: true, mensaje: "Solicitud aprobada y ejecutada", data });
  } catch (error) {
    return responderError(res, error);
  }
}

async function rechazar(req, res) {
  try {
    const data = await aprobacionService.rechazar(req.params.id, req.usuario.ci);
    return res.json({ exito: true, mensaje: "Solicitud rechazada", data });
  } catch (error) {
    return responderError(res, error);
  }
}

module.exports = { listar, aprobar, rechazar };
