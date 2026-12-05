const { obtenerClientePrivado } = require("../config/supabasePrivado");

/**
 * Revalida una sesión contra el estado actual del usuario (mediación completa).
 * Devuelve false ante cualquier duda: error, usuario inexistente o inactivo,
 * o token emitido antes de la última revocación.
 */
async function validarSesion(decoded) {
  if (!decoded?.ci) return false;

  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, estado, sesiones_invalidadas_en")
    .eq("ci", String(decoded.ci))
    .maybeSingle();

  if (error || !data) return false;
  if (data.estado !== true) return false;

  if (data.sesiones_invalidadas_en) {
    const invalidadasEn = new Date(data.sesiones_invalidadas_en).getTime();
    if (Number.isNaN(invalidadasEn)) return false;
    if (typeof decoded.iat !== "number") return false;
    if (decoded.iat * 1000 < invalidadasEn) return false;
  }

  return true;
}

/**
 * Revoca todas las sesiones emitidas hasta `fecha`.
 * Para cambios de contraseña se usa `Date.now() - 1000` para que el token nuevo
 * (cuyo `iat` se trunca al segundo) siga siendo válido.
 */
async function invalidarSesiones(ci, fecha = new Date()) {
  const { error } = await obtenerClientePrivado()
    .from("usuario")
    .update({ sesiones_invalidadas_en: fecha.toISOString() })
    .eq("ci", String(ci));

  if (error) throw error;
}

function margenCambioContrasenia() {
  return new Date(Date.now() - 1000);
}

module.exports = { validarSesion, invalidarSesiones, margenCambioContrasenia };
