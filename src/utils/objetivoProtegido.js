const { obtenerClientePrivado } = require("../config/supabasePrivado");

const ROL_PROTEGIDO = "seguridad";

function errorConEstado(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

/**
 * Menor privilegio: solo el usuario de seguridad puede modificar al usuario de seguridad.
 * Si el objetivo no existe no lanza nada (el servicio llamador devuelve su propio 404).
 */
async function verificarObjetivoNoProtegido(actorCi, objetivoCi) {
  const cis = [...new Set([String(actorCi ?? ""), String(objetivoCi ?? "")])];
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, rol:rol_id_rol(rol)")
    .in("ci", cis);

  if (error) throw error;

  const rolDe = (ci) => (data || []).find((fila) => String(fila.ci) === String(ci))?.rol?.rol;
  const rolObjetivo = rolDe(objetivoCi);
  if (rolObjetivo === undefined) return;

  if (rolObjetivo === ROL_PROTEGIDO && rolDe(actorCi) !== ROL_PROTEGIDO) {
    throw errorConEstado(403, "No puede modificar al usuario de seguridad");
  }
}

/**
 * Variante para controladores con formato { exito, mensaje, errores }.
 * Devuelve true si ya respondió (403 o error de verificación) y el controlador debe terminar.
 */
async function responderSiObjetivoProtegido(req, res) {
  try {
    await verificarObjetivoNoProtegido(req.usuario?.ci, req.params?.ci);
    return false;
  } catch (error) {
    const controlado = error.status && error.status < 500;
    res.status(controlado ? error.status : 500).json({
      exito: false,
      mensaje: controlado ? error.message : "Error interno del servidor",
      errores: [controlado ? error.message : "No se pudo verificar el usuario objetivo"],
    });
    return true;
  }
}

module.exports = { verificarObjetivoNoProtegido, responderSiObjetivoProtegido };
