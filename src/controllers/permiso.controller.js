const permisoService = require("../services/permiso.service");

async function listarPermisos(req, res) {
  try {
    const permisos = await permisoService.listar();
    return res.json({
      exito: true,
      mensaje: "Permisos obtenidos exitosamente",
      data: permisos,
      total: permisos.length,
    });
  } catch (error) {
    console.error("Error en listarPermisos:", error);
    return res.status(500).json({
      exito: false,
      mensaje: "Error al obtener los permisos",
      errores: ["Error interno del servidor"],
    });
  }
}

module.exports = { listarPermisos };
