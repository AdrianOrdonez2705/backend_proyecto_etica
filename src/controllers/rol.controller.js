const rolService = require("../services/rol.service");

function responderError(res, error) {
  if (error.status === 503) return res.status(503).json({ exito: false, mensaje: 'No se pudo completar la operación auditada. Intenta nuevamente.' });
  if (error.status === 400) {
    return res.status(400).json({
      exito: false,
      mensaje: error.message,
      errores: [error.message],
    });
  }
  if (error.status === 404) {
    return res.status(404).json({
      exito: false,
      mensaje: error.message,
      errores: [error.message],
    });
  }
  if (error.status === 409) {
    return res.status(409).json({
      exito: false,
      mensaje: error.message,
      errores: [error.message],
    });
  }
  console.error("Error en rol.controller:", error);
  return res.status(500).json({
    exito: false,
    mensaje: "Error interno del servidor",
    errores: [error.message],
  });
}

async function crearRol(req, res) {
  try {
    const { rol, descripcion, permisos } = req.body;
    const creado = await rolService.crear({ rol, descripcion, permisos });
    return res.status(201).json({
      exito: true,
      mensaje: "Rol creado exitosamente",
      data: creado,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function listarRoles(req, res) {
  try {
    const roles = await rolService.listar();
    return res.json({
      exito: true,
      mensaje: "Roles obtenidos exitosamente",
      data: roles,
      total: roles.length,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function verRol(req, res) {
  try {
    const rol = await rolService.ver(req.params.id);
    return res.json({
      exito: true,
      mensaje: "Rol obtenido exitosamente",
      data: rol,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function editarRol(req, res) {
  try {
    const rol = await rolService.editar(req.params.id, req.body);
    return res.json({
      exito: true,
      mensaje: "Rol actualizado exitosamente",
      data: rol,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function asignarPermisos(req, res) {
  try {
    const rol = await rolService.asignarPermisos(
      req.params.id,
      req.body.permisos,
    );
    return res.json({
      exito: true,
      mensaje: "Permisos asignados exitosamente",
      data: rol,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function eliminarRol(req, res) {
  try {
    const resultado = await rolService.eliminar(req.params.id);
    return res.json({
      exito: true,
      mensaje: "Rol eliminado exitosamente",
      data: resultado,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

module.exports = {
  crearRol,
  listarRoles,
  verRol,
  editarRol,
  asignarPermisos,
  eliminarRol,
};
