const recuperacionService = require("../services/recuperacion.service");
const { obtenerIpCliente } = require("../utils/ip");
const { respuestaFalloDb } = require("../utils/dbErrors");

function responderFalloDb(res, error) {
  const falloDb = respuestaFalloDb(error);
  if (!falloDb) return false;

  const estado =
    falloDb.mensaje === "Error de conectividad con la base de datos"
      ? 503
      : 500;

  res.status(estado).json({
    exito: false,
    mensaje: falloDb.mensaje,
    errores: falloDb.errores,
  });
  return true;
}

class RecuperacionController {
  async solicitar(req, res) {
    try {
      const identificador =
        req.body.identificador || req.body.login_id || req.body.correo;

      if (!identificador) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["El Login ID o correo es requerido"],
        });
      }

      const ip = obtenerIpCliente(req);
      const resultado = await recuperacionService.solicitar(
        identificador,
        ip,
      );

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
        });
      }

      if (resultado.mensaje === "Error de validación") {
        return res.status(400).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        });
      }

      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    } catch (error) {
      console.error("Error en controlador solicitar recuperación:", error);
      if (responderFalloDb(res, error)) return;

      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async verificarToken(req, res) {
    try {
      const token = req.query.token;

      if (!token) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["El token es requerido"],
        });
      }

      const resultado = await recuperacionService.validarToken(token);

      return res.status(200).json({
        exito: true,
        data: { valido: Boolean(resultado.valido) },
      });
    } catch (error) {
      console.error("Error en controlador verificar token:", error);
      if (responderFalloDb(res, error)) return;

      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async restablecer(req, res) {
    try {
      const { token, nueva } = req.body;

      if (!token || !nueva) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["El token y la nueva contraseña son requeridos"],
        });
      }

      const ip = obtenerIpCliente(req);
      const resultado = await recuperacionService.restablecer(
        token,
        nueva,
        ip,
      );

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
        });
      }

      if (resultado.codigo === "CAMBIO_CONFLICTIVO") {
        return res.status(409).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
          codigo: resultado.codigo,
        });
      }

      if (resultado.codigo === "USUARIO_NO_ENCONTRADO") {
        return res.status(404).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
          codigo: resultado.codigo,
        });
      }

      if (
        resultado.mensaje === "Error de validación" ||
        resultado.mensaje === "Enlace inválido o expirado" ||
        resultado.mensaje === "Error al restablecer la contraseña"
      ) {
        const cuerpo = {
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        };
        if (resultado.codigo) cuerpo.codigo = resultado.codigo;
        return res.status(400).json(cuerpo);
      }

      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    } catch (error) {
      console.error("Error en controlador restablecer contraseña:", error);
      if (responderFalloDb(res, error)) return;

      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }
}

module.exports = new RecuperacionController();
