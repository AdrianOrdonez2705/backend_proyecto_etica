const usuarioService = require("../services/usuario.service");
const { obtenerIpCliente } = require("../utils/ip");
const { verificarObjetivoNoProtegido } = require("../utils/objetivoProtegido");
const { obtenerClientePrivado } = require("../config/supabasePrivado");
const { obtenerIdRolSeguridad } = require("../services/seguridadMinima.service");

function errorConEstado(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

// Separación de privilegios: nadie desbloquea ni elimina su propia cuenta.
function impedirAccionPropia(req) {
  if (String(req.params.ci) === String(req.usuario.ci)) {
    throw errorConEstado(403, "No puede ejecutar esta acción sobre su propia cuenta");
  }
}

// Usuario de seguridad activo: estado = true y rol 'seguridad'.
async function esSeguridadActivo(ci) {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, estado, rol:rol_id_rol(rol)")
    .eq("ci", String(ci ?? ""))
    .eq("estado", true)
    .maybeSingle();

  if (error) throw error;
  return !!data && data.estado === true && data.rol?.rol === "seguridad";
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
  console.error("Error en usuario.controller:", error);
  return res.status(500).json({
    exito: false,
    mensaje: "Error interno del servidor",
    errores: ["Error interno del servidor"],
  });
}

async function crearUsuario(req, res) {
  try {
    const idRolSeguridad = await obtenerIdRolSeguridad();
    if (
      idRolSeguridad !== null &&
      String(req.body?.rol_id_rol ?? "") === String(idRolSeguridad) &&
      !(await esSeguridadActivo(req.usuario.ci))
    ) {
      throw errorConEstado(403, "Solo un usuario de seguridad puede crear usuarios de seguridad");
    }
    const resultado = await usuarioService.crearUsuario(req.body);
    return res.status(201).json({
      exito: true,
      mensaje: "Usuario creado exitosamente",
      data: resultado,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function listarUsuarios(req, res) {
  try {
    const usuarios = await usuarioService.listarUsuarios();
    return res.json({
      exito: true,
      mensaje: "Usuarios obtenidos exitosamente",
      data: usuarios,
      total: usuarios.length,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function obtenerUsuario(req, res) {
  try {
    const usuario = await usuarioService.obtenerUsuario(req.params.ci);
    return res.json({
      exito: true,
      mensaje: "Usuario obtenido exitosamente",
      data: usuario,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function editarUsuario(req, res) {
  try {
    await verificarObjetivoNoProtegido(req.usuario.ci, req.params.ci);
    const usuario = await usuarioService.editarUsuario(
      req.params.ci,
      req.body,
    );
    return res.json({
      exito: true,
      mensaje: "Usuario actualizado exitosamente",
      data: usuario,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function eliminarUsuario(req, res) {
  try {
    const propio = String(req.params.ci) === String(req.usuario.ci);
    if (propio) {
      // Solo un usuario de seguridad puede eliminarse a sí mismo (el servicio aplica el mínimo).
      if (!(await esSeguridadActivo(req.usuario.ci))) {
        throw errorConEstado(403, "No puede ejecutar esta acción sobre su propia cuenta");
      }
    } else {
      await verificarObjetivoNoProtegido(req.usuario.ci, req.params.ci);
    }
    const resultado = await usuarioService.eliminarUsuario(req.params.ci, { propio });
    return res.json({
      exito: true,
      mensaje: "Usuario eliminado exitosamente",
      data: resultado,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

function validarCuerpoCambioRol(body) {
  const datos = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const extra = Object.keys(datos).filter((clave) => clave !== "rol_id_rol");
  if (extra.length > 0) {
    throw errorConEstado(400, "Campo no permitido: " + extra.join(", "));
  }
  const valor = datos.rol_id_rol;
  const numero = Number(valor);
  if (
    valor === undefined ||
    valor === null ||
    valor === "" ||
    typeof valor === "boolean" ||
    !Number.isSafeInteger(numero) ||
    numero <= 0
  ) {
    throw errorConEstado(400, "El rol es requerido y debe ser un entero positivo");
  }
  return numero;
}

async function cambiarRol(req, res) {
  try {
    const nuevoRolId = validarCuerpoCambioRol(req.body);
    if (!(await esSeguridadActivo(req.usuario.ci))) {
      throw errorConEstado(403, "Solo un usuario de seguridad puede cambiar roles");
    }
    const propio = String(req.params.ci) === String(req.usuario.ci);
    if (!propio) {
      await verificarObjetivoNoProtegido(req.usuario.ci, req.params.ci);
    }
    const resultado = await usuarioService.cambiarRol(req.params.ci, nuevoRolId, req.usuario.ci);
    return res.json({
      exito: true,
      mensaje: "Rol actualizado exitosamente",
      data: { ...resultado, propio },
    });
  } catch (error) {
    if (error.status === 503) {
      return res.status(503).json({
        exito: false,
        mensaje: "No se pudo completar el cambio de rol. Intenta nuevamente.",
      });
    }
    return responderError(res, error);
  }
}

async function verAcademico(req, res) {
  try {
    const ficha = await usuarioService.verAcademico(req.params.ci);
    return res.json({
      exito: true,
      mensaje: "Información obtenida exitosamente",
      data: ficha,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function desbloquearUsuario(req, res) {
  try {
    impedirAccionPropia(req);
    await verificarObjetivoNoProtegido(req.usuario.ci, req.params.ci);
    const resultado = await usuarioService.desbloquearUsuario(
      req.params.ci,
      req.usuario.ci,
      obtenerIpCliente(req),
    );
    return res.json({
      exito: true,
      mensaje: "Usuario desbloqueado exitosamente",
      data: resultado,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

module.exports = {
  crearUsuario,
  listarUsuarios,
  obtenerUsuario,
  editarUsuario,
  eliminarUsuario,
  cambiarRol,
  verAcademico,
  desbloquearUsuario,
};
