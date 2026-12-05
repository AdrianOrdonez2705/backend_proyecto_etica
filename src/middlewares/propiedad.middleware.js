const propiedad = require("../utils/propiedad");

const ENTERO_POSITIVO = /^[1-9][0-9]{0,9}$/;

/**
 * Verificación centralizada de propiedad: la materia indicada en
 * req[origen][campo] debe pertenecer al docente autenticado.
 * Falla cerrada: cualquier error al consultar responde 403.
 */
function verificarPropiedadMateria(origen, campo) {
  if (!["params", "body"].includes(origen)) {
    throw new Error(`Origen no soportado: ${origen}`);
  }

  return async (req, res, next) => {
    const valor = req[origen]?.[campo];
    if (!ENTERO_POSITIVO.test(String(valor ?? ""))) {
      return res.status(400).json({
        exito: false,
        mensaje: "Parámetro inválido",
        errores: [`${campo} con formato inválido`],
      });
    }

    let esPropietario = false;
    try {
      esPropietario = await propiedad.esMateriaDeDocente(Number(valor), req.usuario?.ci);
    } catch (error) {
      esPropietario = false;
    }

    if (!esPropietario) {
      return res.status(403).json({
        exito: false,
        mensaje: "Acceso prohibido",
        errores: ["La materia no pertenece al docente autenticado"],
        codigo: "NO_PROPIETARIO",
      });
    }

    next();
  };
}

module.exports = { verificarPropiedadMateria };
