const JwtUtils = require("../utils/jwt");
const permisoService = require("../services/permiso.service");

const verificarAutenticacion = (req, res, next) => {
  return JwtUtils.verificarTokenMiddleware(req, res, next);
};

const verificarTokenCambioContrasenia = (req, res, next) => {
  return JwtUtils.verificarTokenCambioContraseniaMiddleware(req, res, next);
};

const verificarPermisoCodigo = (codigo) => {
  return async (req, res, next) => {
    try {
      if (!req.usuario) {
        return res.status(401).json({
          exito: false,
          mensaje: "No autorizado",
          errores: ["Usuario no autenticado"],
        });
      }

      let permisos;
      try {
        permisos = await permisoService.permisosDeUsuario(req.usuario.ci);
      } catch (errorVerificacion) {
        return res.status(403).json({
          exito: false,
          mensaje: "Acceso prohibido",
          errores: ["No se pudieron verificar los permisos"],
        });
      }

      if (!permisos.includes(codigo)) {
        return res.status(403).json({
          exito: false,
          mensaje: "Acceso prohibido",
          errores: ["No tiene el permiso requerido: " + codigo],
        });
      }

      next();
    } catch (error) {
      console.error("Error al verificar permiso:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Error al verificar permisos"],
      });
    }
  };
};

const verificarAccesoPropioOAdmin = (permisoCodigo = "usuarios.ver") => {
  return async (req, res, next) => {
    try {
      if (!req.usuario) {
        return res.status(401).json({
          exito: false,
          mensaje: "No autorizado",
          errores: ["Usuario no autenticado"],
        });
      }

      const usuario = req.usuario;
      const ciSolicitado = req.params.ci;

      if (String(usuario.ci) === String(ciSolicitado)) {
        return next();
      }

      let permisos;
      try {
        permisos = await permisoService.permisosDeUsuario(usuario.ci);
      } catch (permisoError) {
        console.error("Error al verificar permisos:", permisoError);
        return res.status(500).json({
          exito: false,
          mensaje: "Error interno del servidor",
          errores: ["Error al verificar autorización"],
        });
      }

      if (permisos.includes(permisoCodigo)) {
        return next();
      }

      return res.status(403).json({
        exito: false,
        mensaje: "Acceso prohibido",
        errores: ["No autorizado para ver este registro"],
      });
    } catch (error) {
      console.error("Error en verificarAccesoPropioOAdmin:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Error al procesar la solicitud"],
      });
    }
  };
};

module.exports = {
  verificarAutenticacion,
  verificarPermisoCodigo,
  verificarAccesoPropioOAdmin,
  verificarTokenCambioContrasenia,
};
