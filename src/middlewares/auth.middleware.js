const JwtUtils = require("../utils/jwt");

const verificarAutenticacion = (req, res, next) => {
  return JwtUtils.verificarTokenMiddleware(req, res, next);
};

const verificarRol = (rolesPermitidos) => {
  return (req, res, next) => {
    if (!req.usuario) {
      return res.status(401).json({
        exito: false,
        mensaje: "No autorizado",
        errores: ["Usuario no autenticado"],
      });
    }

    const rolUsuario = req.usuario.rol?.id || req.usuario.rol;

    if (!rolesPermitidos.includes(rolUsuario)) {
      return res.status(403).json({
        exito: false,
        mensaje: "Acceso prohibido",
        errores: ["No tiene permisos suficientes para esta operación"],
      });
    }

    next();
  };
};

const verificarPermiso = (permiso) => {
  return async (req, res, next) => {
    try {
      if (!req.usuario) {
        return res.status(401).json({
          exito: false,
          mensaje: "No autorizado",
          errores: ["Usuario no autenticado"],
        });
      }

      const supabase = require("../config/supabase");

      const { data, error } = await supabase
        .from("usuario")
        .select("rol:rol_id_rol(accesos)")
        .eq("ci", req.usuario.ci)
        .single();

      if (error || !data) {
        return res.status(403).json({
          exito: false,
          mensaje: "Acceso prohibido",
          errores: ["No se pudieron verificar los permisos"],
        });
      }

      const accesos = data.rol.accesos || "";
      const permisos = accesos.split(",").map((p) => p.trim());

      if (!permisos.includes(permiso)) {
        return res.status(403).json({
          exito: false,
          mensaje: "Acceso prohibido",
          errores: [`No tiene el permiso requerido: ${permiso}`],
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

const verificarAccesoPropioOAdmin = (
  permisoRequerido = "registro de usuarios",
) => {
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

      try {
        const supabase = require("../config/supabase");

        const { data, error } = await supabase
          .from("usuario")
          .select("rol:rol_id_rol(accesos)")
          .eq("ci", usuario.ci)
          .single();

        if (error || !data) {
          return res.status(403).json({
            exito: false,
            mensaje: "Acceso prohibido",
            errores: ["No tiene permisos para ver este registro"],
          });
        }

        const accesos = data.rol.accesos || "";
        const permisos = accesos.split(",").map((p) => p.trim());

        if (permisos.includes(permisoRequerido)) {
          return next();
        }

        return res.status(403).json({
          exito: false,
          mensaje: "Acceso prohibido",
          errores: ["No autorizado para ver este registro"],
        });
      } catch (permisoError) {
        console.error("Error al verificar permisos:", permisoError);
        return res.status(500).json({
          exito: false,
          mensaje: "Error interno del servidor",
          errores: ["Error al verificar autorización"],
        });
      }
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
  verificarRol,
  verificarPermiso,
  verificarAccesoPropioOAdmin,
};
