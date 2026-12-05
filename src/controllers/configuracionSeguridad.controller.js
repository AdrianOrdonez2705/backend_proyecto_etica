const seguridadService = require("../services/seguridad.service");
const { respuestaFalloDb } = require("../utils/dbErrors");
const aprobacionService = require("../services/aprobacion.service");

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
      // Doble control: se valida igual que antes y se registra una solicitud.
      const validacion = seguridadService.validarConfiguracion(req.body);

      if (!validacion.valida) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: validacion.errores,
        });
      }

      const data = await aprobacionService.crearSolicitud({
        tipo: "CONFIG_SEGURIDAD",
        payload: {
          dias_vida_contrasenia: validacion.valores.dias,
          historial_contrasenias: validacion.valores.historial,
        },
        solicitanteCi: req.usuario.ci,
      });

      return res.status(202).json({
        exito: true,
        mensaje: "Solicitud registrada; requiere aprobación de otro usuario",
        data,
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
