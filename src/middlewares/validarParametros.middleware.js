/**
 * Validación de formato de parámetros de ruta (cero confianza).
 *
 * Reglas:
 * - ci:     5 a 12 dígitos con complemento opcional (p. ej. "1234567-1A").
 *           Revisado contra la tabla `usuario` de testing (13 CI de 5 a 9 dígitos)
 *           y contra los CI usados en backend/src/test; todos cumplen.
 * - entero: entero positivo sin ceros a la izquierda (máx. 10 dígitos).
 * - codigo: código alfanumérico de carrera u otros recursos (1 a 30 caracteres).
 * - uuid:   identificador UUID (registros de eventos, solicitudes de aprobación).
 */
const REGLAS = Object.freeze({
  ci: /^[0-9]{5,12}(-[0-9A-Z]{1,3})?$/,
  entero: /^[1-9][0-9]{0,9}$/,
  codigo: /^[A-Za-z0-9_-]{1,30}$/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
});

function validarParametros(reglas) {
  for (const [nombre, tipo] of Object.entries(reglas)) {
    if (!REGLAS[tipo]) {
      throw new Error(`Regla de parámetro desconocida para ${nombre}: ${tipo}`);
    }
  }

  return (req, res, next) => {
    for (const [nombre, tipo] of Object.entries(reglas)) {
      const valor = req.params?.[nombre];
      if (typeof valor !== "string" || !REGLAS[tipo].test(valor)) {
        return res.status(400).json({
          exito: false,
          mensaje: "Parámetro inválido",
          errores: [`${nombre} con formato inválido`],
        });
      }
    }
    next();
  };
}

module.exports = { validarParametros, REGLAS };
