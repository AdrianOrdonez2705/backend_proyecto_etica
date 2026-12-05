const administradorService = require("../services/administrador.service");
const { responderSiObjetivoProtegido } = require("../utils/objetivoProtegido");

class AdministradorController {
  async registrar(req, res) {
    try {
      const datosAdministrador = req.body;

      const resultado =
        await administradorService.registrarAdministrador(datosAdministrador);

      if (resultado.exito) {
        return res.status(201).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      } else {
        return res.status(400).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        });
      }
    } catch (error) {
      console.error("Error en controlador registrar:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async obtenerTodos(req, res) {
    try {
      const resultado = await administradorService.obtenerAdministradores();

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          total: resultado.total || resultado.data.length,
          data: resultado.data,
        });
      } else {
        return res.status(400).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        });
      }
    } catch (error) {
      console.error("Error en controlador obtenerTodos:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async actualizarParcial(req, res) {
    try {
      if (await responderSiObjetivoProtegido(req, res)) return;
      const { ci } = req.params;
      const datosActualizar = req.body;

      if (!datosActualizar || Object.keys(datosActualizar).length === 0) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["Debe enviar al menos un campo para actualizar"],
        });
      }

      const resultado = await administradorService.actualizarAdministrador(
        ci,
        datosActualizar,
      );

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          camposActualizados: resultado.camposActualizados,
          data: resultado.data,
        });
      } else {
        let statusCode = 400;
        if (resultado.mensaje === "Administrador no encontrado") {
          statusCode = 404;
        }

        return res.status(statusCode).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        });
      }
    } catch (error) {
      console.error("Error en controlador actualizarParcial:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async eliminar(req, res) {
    try {
      if (await responderSiObjetivoProtegido(req, res)) return;
      const { ci } = req.params;

      const resultado = await administradorService.eliminarAdministrador(ci);

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          detalles: resultado.detalles,
          data: resultado.data,
        });
      } else {
        let statusCode = 400;
        if (resultado.mensaje === "Administrador no encontrado") {
          statusCode = 404;
        } else if (resultado.mensaje === "Operación no permitida") {
          statusCode = 409;
        }

        return res.status(statusCode).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        });
      }
    } catch (error) {
      console.error("Error en controlador eliminar:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }
}

module.exports = new AdministradorController();
