const { obtenerClientePrivado } = require("../config/supabasePrivado");

const MENSAJE_MINIMO_SEGURIDAD = "Debe existir al menos un usuario de seguridad activo";
const CODIGO_MINIMO_SEGURIDAD = "MINIMO_UN_SEGURIDAD";

async function obtenerIdRolSeguridad() {
  const { data, error } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol")
    .eq("rol", "seguridad")
    .maybeSingle();

  if (error) throw error;
  return data ? data.id_rol : null;
}

/**
 * Cuenta los usuarios de seguridad activos (estado = true).
 * Si se indica `excluirCi`, ese usuario no se cuenta.
 */
async function contarSeguridadActivos(excluirCi) {
  const idRol = await obtenerIdRolSeguridad();
  if (idRol === null || idRol === undefined) return 0;

  let consulta = obtenerClientePrivado()
    .from("usuario")
    .select("ci", { count: "exact", head: true })
    .eq("estado", true)
    .eq("rol_id_rol", idRol);

  if (excluirCi !== undefined && excluirCi !== null) {
    consulta = consulta.neq("ci", String(excluirCi));
  }

  const { count, error } = await consulta;
  if (error) throw error;
  return count ?? 0;
}

// Error lanzado por el trigger trg_usuario_minimo_seguridad.
function esErrorMinimoSeguridad(error) {
  return String(error?.message || "").includes(CODIGO_MINIMO_SEGURIDAD);
}

module.exports = {
  obtenerIdRolSeguridad,
  contarSeguridadActivos,
  esErrorMinimoSeguridad,
  MENSAJE_MINIMO_SEGURIDAD,
};
