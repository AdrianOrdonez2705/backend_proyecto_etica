const rolService = require("../services/rol.service");
const aprobacionService = require("../services/aprobacion.service");
const { obtenerClientePrivado } = require("../config/supabasePrivado");

const MENSAJE_SOLICITUD = "Solicitud registrada; requiere aprobación de otro usuario";

// Separación de privilegios: nadie modifica el rol que tiene asignado.
async function esRolPropio(req) {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("rol_id_rol")
    .eq("ci", String(req.usuario.ci))
    .maybeSingle();
  if (error) throw error;
  // Falla cerrada: sin rol conocido se trata como propio.
  if (!data) return true;
  return String(data.rol_id_rol) === String(req.params.id);
}

function responderRolPropio(res) {
  return res.status(403).json({
    exito: false,
    mensaje: "No puede modificar el rol que usted tiene asignado",
    errores: ["No puede modificar el rol que usted tiene asignado"],
  });
}

function responderError(res, error) {
  if (error.status === 503) return res.status(503).json({ exito: false, mensaje: 'No se pudo completar la operación auditada. Intenta nuevamente.' });
  if (error.status === 400) {
    return res.status(400).json({
      exito: false,
      mensaje: error.message,
      errores: [error.message],
    });
  }
  if (error.status === 403) {
    return res.status(403).json({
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
    errores: ["Error interno del servidor"],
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
    if (await esRolPropio(req)) return responderRolPropio(res);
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
    if (await esRolPropio(req)) return responderRolPropio(res);
    // Doble control: se valida igual que antes y se registra una solicitud.
    const payload = await rolService.validarAsignarPermisos(
      req.params.id,
      req.body.permisos,
    );
    const data = await aprobacionService.crearSolicitud({
      tipo: "ROL_PERMISOS",
      payload,
      solicitanteCi: req.usuario.ci,
    });
    return res.status(202).json({ exito: true, mensaje: MENSAJE_SOLICITUD, data });
  } catch (error) {
    return responderError(res, error);
  }
}

async function eliminarRol(req, res) {
  try {
    if (await esRolPropio(req)) return responderRolPropio(res);
    const payload = await rolService.validarEliminar(req.params.id);
    const data = await aprobacionService.crearSolicitud({
      tipo: "ROL_ELIMINAR",
      payload,
      solicitanteCi: req.usuario.ci,
    });
    return res.status(202).json({ exito: true, mensaje: MENSAJE_SOLICITUD, data });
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
