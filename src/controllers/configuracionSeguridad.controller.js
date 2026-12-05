const seguridadService = require("../services/seguridad.service");
const { respuestaFalloDb } = require("../utils/dbErrors");

function responderFalloDb(res, error) {
  const falloDb = respuestaFalloDb(error);
  if (!falloDb) return false;

  const estado =
    falloDb.mensaje === "Error de conectividad con la base de datos" ? 503 : 500;

  res.status(estado).json({
    exito: false,
    mensaje: falloDb.mensaje,
    errores: falloDb.errores,
  });
  return true;
}

class ConfiguracionSeguridadController {
  async obtener(req, res) {
    try {
      const config = await seguridadService.obtenerConfiguracion();
      return res.status(200).json({
        exito: true,
        mensaje: "Configuración obtenida",
        data: config,
      });
    } catch (error) {
      if (responderFalloDb(res, error)) return;

      if (error.codigo === "CONFIGURACION_SEGURIDAD_NO_ENCONTRADA") {
        return res.status(404).json({
          exito: false,
          mensaje: error.message,
          errores: ['La configuración de seguridad no está disponible. Contacta al administrador.'],
        });
      }

      console.error("Error en controlador obtener configuración:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async actualizar(req, res) {
    try {
      const resultado = await seguridadService.actualizarConfiguracion(
        req.body,
        req.usuario.ci,
      );

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      }

      return res.status(400).json({
        exito: false,
        mensaje: resultado.mensaje,
        errores: resultado.errores,
      });
    } catch (error) {
      if (error.status === 503) return res.status(503).json({ exito: false, mensaje: 'No se pudo completar la operación auditada. Intenta nuevamente.' });
      if (responderFalloDb(res, error)) return;

      console.error("Error en controlador actualizar configuración:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }
}

module.exports = new ConfiguracionSeguridadController();
