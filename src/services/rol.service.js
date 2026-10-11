const supabase = require("../config/supabase");
const permisoService = require("./permiso.service");

const ROLES_BASE = ["seguridad", "administrador", "docente", "estudiante"];

function errorConEstado(status, mensaje) {
  const err = new Error(mensaje);
  err.status = status;
  return err;
}

async function adjuntarPermisos(rolId) {
  const { data, error } = await supabase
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

  if (!Array.isArray(permisos) || permisos.length === 0) {
    throw errorConEstado(400, "El rol debe tener al menos un permiso");
  }

  const { data: existente, error: errorExistente } = await supabase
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

  const { data: creado, error: errorCrear } = await supabase
    .from("rol")
    .insert([{ rol: nombre, descripcion: descripcion || null }])
    .select("id_rol, rol, descripcion")
    .single();

  if (errorCrear) throw errorCrear;

  const filas = [...new Set(permisos)].map((codigo) => ({
    rol_id_rol: creado.id_rol,
    permiso_codigo: codigo,
  }));

  const { error: errorPuente } = await supabase
    .from("rol_permiso")
    .insert(filas);

  if (errorPuente) throw errorPuente;

  return {
    id_rol: creado.id_rol,
    rol: creado.rol,
    descripcion: creado.descripcion,
    permisos: [...new Set(permisos)],
  };
}

async function listar() {
  const { data: roles, error } = await supabase
    .from("rol")
    .select("id_rol, rol, descripcion")
    .order("rol", { ascending: true });

  if (error) throw error;

  const { data: puentes, error: errorPuentes } = await supabase
    .from("rol_permiso")
    .select("rol_id_rol, permiso_codigo");

  if (errorPuentes) throw errorPuentes;

  const { data: usuarios, error: errorUsuarios } = await supabase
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
  const { data: rol, error } = await supabase
    .from("rol")
    .select("id_rol, rol, descripcion")
    .eq("id_rol", Number(idRol))
    .maybeSingle();

  if (error) throw error;
  if (!rol) {
    throw errorConEstado(404, "Rol no encontrado");
  }

  const { data: usuarios, error: errorUsuarios } = await supabase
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
  const { data: rol, error: errorRol } = await supabase
    .from("rol")
    .select("id_rol")
    .eq("id_rol", Number(idRol))
    .maybeSingle();

  if (errorRol) throw errorRol;
  if (!rol) {
    throw errorConEstado(404, "Rol no encontrado");
  }

  const { data, error } = await supabase
    .from("rol")
    .update({ descripcion: descripcion || null })
    .eq("id_rol", Number(idRol))
    .select("id_rol, rol, descripcion")
    .single();

  if (error) throw error;

  return {
    id_rol: data.id_rol,
    rol: data.rol,
    descripcion: data.descripcion,
    permisos: await adjuntarPermisos(data.id_rol),
  };
}

async function asignarPermisos(idRol, permisos) {
  const { data: rol, error: errorRol } = await supabase
    .from("rol")
    .select("id_rol, rol")
    .eq("id_rol", Number(idRol))
    .maybeSingle();

  if (errorRol) throw errorRol;
  if (!rol) {
    throw errorConEstado(404, "Rol no encontrado");
  }

  if (!Array.isArray(permisos) || permisos.length === 0) {
    throw errorConEstado(400, "El rol debe tener al menos un permiso");
  }

  const inexistentes = await permisoService.existenCodigos(permisos);
  if (inexistentes.length > 0) {
    throw errorConEstado(
      400,
      "Permisos inexistentes: " + inexistentes.join(", "),
    );
  }

  const { error: errorBorrar } = await supabase
    .from("rol_permiso")
    .delete()
    .eq("rol_id_rol", rol.id_rol);

  if (errorBorrar) throw errorBorrar;

  const filas = [...new Set(permisos)].map((codigo) => ({
    rol_id_rol: rol.id_rol,
    permiso_codigo: codigo,
  }));

  const { error: errorInsertar } = await supabase
    .from("rol_permiso")
    .insert(filas);

  if (errorInsertar) throw errorInsertar;

  return {
    id_rol: rol.id_rol,
    rol: rol.rol,
    permisos: [...new Set(permisos)],
  };
}

async function eliminar(idRol) {
  const { data: rol, error: errorRol } = await supabase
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

  const { data: usuarios, error: errorUsuarios } = await supabase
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

  const { error: errorBorrar } = await supabase
    .from("rol")
    .delete()
    .eq("id_rol", rol.id_rol);

  if (errorBorrar) throw errorBorrar;

  return { eliminado: true, id_rol: rol.id_rol };
}

module.exports = {
  ROLES_BASE,
  crear,
  listar,
  ver,
  editar,
  asignarPermisos,
  eliminar,
};
