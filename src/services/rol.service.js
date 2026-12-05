const { obtenerClientePrivado } = require("../config/supabasePrivado");
const permisoService = require("./permiso.service");
const { ejecutar } = require('./auditoriaPrivilegios.service');

const ROLES_BASE = ["seguridad", "administrador", "docente", "estudiante"];

function errorConEstado(status, mensaje) {
  const err = new Error(mensaje);
  err.status = status;
  return err;
}

async function adjuntarPermisos(rolId) {
  const { data, error } = await obtenerClientePrivado()
    .from("rol_permiso")
    .select("permiso_codigo")
    .eq("rol_id_rol", rolId);

  if (error) throw error;
  return (data || []).map((fila) => fila.permiso_codigo);
}

async function crear({ rol, descripcion, permisos }) {
  const nombre = String(rol || "").trim().toLowerCase();

  if (!nombre) {
    throw errorConEstado(400, "El nombre del rol es requerido");
  }

  if (!Array.isArray(permisos) || permisos.length === 0 || permisos.length > 100 || permisos.some(p => typeof p !== 'string' || p.length > 80)) {
    throw errorConEstado(400, "El rol debe tener al menos un permiso");
  }

  const { data: existente, error: errorExistente } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol")
    .eq("rol", nombre)
    .maybeSingle();

  if (errorExistente) throw errorExistente;
  if (existente) {
    throw errorConEstado(409, "Ya existe un rol con ese nombre");
  }

  const inexistentes = await permisoService.existenCodigos(permisos);
  if (inexistentes.length > 0) {
    throw errorConEstado(
      400,
      "Permisos inexistentes: " + inexistentes.join(", "),
    );
  }

  return ejecutar('auditar_rol', { p_operacion: 'CREAR', p_id: null, p_nombre: nombre, p_descripcion: descripcion || null, p_permisos: [...new Set(permisos)] });
}

async function listar() {
  const { data: roles, error } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol, rol, descripcion")
    .order("rol", { ascending: true });

  if (error) throw error;

  const { data: puentes, error: errorPuentes } = await obtenerClientePrivado()
    .from("rol_permiso")
    .select("rol_id_rol, permiso_codigo");

  if (errorPuentes) throw errorPuentes;

  const { data: usuarios, error: errorUsuarios } = await obtenerClientePrivado()
    .from("usuario")
    .select("rol_id_rol")
    .eq("estado", true);

  if (errorUsuarios) throw errorUsuarios;

  const porRol = {};
  (puentes || []).forEach((fila) => {
    if (!porRol[fila.rol_id_rol]) porRol[fila.rol_id_rol] = [];
    porRol[fila.rol_id_rol].push(fila.permiso_codigo);
  });

  const conteo = {};
  (usuarios || []).forEach((fila) => {
    conteo[fila.rol_id_rol] = (conteo[fila.rol_id_rol] || 0) + 1;
  });

  return (roles || []).map((rol) => ({
    id_rol: rol.id_rol,
    rol: rol.rol,
    descripcion: rol.descripcion,
    base: ROLES_BASE.includes(rol.rol),
    total_usuarios: conteo[rol.id_rol] || 0,
    permisos: porRol[rol.id_rol] || [],
  }));
}

async function ver(idRol) {
  const { data: rol, error } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol, rol, descripcion")
    .eq("id_rol", Number(idRol))
    .maybeSingle();

  if (error) throw error;
  if (!rol) {
    throw errorConEstado(404, "Rol no encontrado");
  }

  const { data: usuarios, error: errorUsuarios } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci")
    .eq("rol_id_rol", rol.id_rol)
    .eq("estado", true);

  if (errorUsuarios) throw errorUsuarios;

  return {
    id_rol: rol.id_rol,
    rol: rol.rol,
    descripcion: rol.descripcion,
    base: ROLES_BASE.includes(rol.rol),
    total_usuarios: (usuarios || []).length,
    permisos: await adjuntarPermisos(rol.id_rol),
  };
}

async function editar(idRol, { descripcion }) {
  const { data: rol, error: errorRol } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol")
    .eq("id_rol", Number(idRol))
    .maybeSingle();

  if (errorRol) throw errorRol;
  if (!rol) {
    throw errorConEstado(404, "Rol no encontrado");
  }

  return ejecutar('auditar_rol', { p_operacion: 'EDITAR', p_id: Number(idRol), p_nombre: null, p_descripcion: descripcion || null, p_permisos: null });
}

async function validarAsignarPermisos(idRol, permisos) {
  const { data: rol, error: errorRol } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol, rol")
    .eq("id_rol", Number(idRol))
    .maybeSingle();

  if (errorRol) throw errorRol;
  if (!rol) {
    throw errorConEstado(404, "Rol no encontrado");
  }

  if (!Array.isArray(permisos) || permisos.length === 0 || permisos.length > 100 || permisos.some(p => typeof p !== 'string' || p.length > 80)) {
    throw errorConEstado(400, "El rol debe tener al menos un permiso");
  }

  const inexistentes = await permisoService.existenCodigos(permisos);
  if (inexistentes.length > 0) {
    throw errorConEstado(
      400,
      "Permisos inexistentes: " + inexistentes.join(", "),
    );
  }

  return { id_rol: rol.id_rol, permisos: [...new Set(permisos)] };
}

async function asignarPermisos(idRol, permisos) {
  const validado = await validarAsignarPermisos(idRol, permisos);
  return ejecutar('auditar_rol', { p_operacion: 'PERMISOS', p_id: validado.id_rol, p_nombre: null, p_descripcion: null, p_permisos: validado.permisos });
}

async function validarEliminar(idRol) {
  const { data: rol, error: errorRol } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol, rol")
    .eq("id_rol", Number(idRol))
    .maybeSingle();

  if (errorRol) throw errorRol;
  if (!rol) {
    throw errorConEstado(404, "Rol no encontrado");
  }

  if (ROLES_BASE.includes(rol.rol)) {
    throw errorConEstado(400, "No se puede eliminar un rol base del sistema");
  }

  const { data: usuarios, error: errorUsuarios } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci")
    .eq("rol_id_rol", rol.id_rol)
    .eq("estado", true)
    .limit(1);

  if (errorUsuarios) throw errorUsuarios;
  if (usuarios && usuarios.length > 0) {
    throw errorConEstado(
      400,
      "No se puede eliminar un rol con usuarios asignados",
    );
  }

  return { id_rol: rol.id_rol };
}

async function eliminar(idRol) {
  const validado = await validarEliminar(idRol);
  return ejecutar('auditar_rol', { p_operacion: 'ELIMINAR', p_id: validado.id_rol, p_nombre: null, p_descripcion: null, p_permisos: null });
}

module.exports = {
  ROLES_BASE,
  crear,
  listar,
  ver,
  editar,
  asignarPermisos,
  validarAsignarPermisos,
  eliminar,
  validarEliminar,
};
