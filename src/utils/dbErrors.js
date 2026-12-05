const { registrarErrorInterno } = require('./erroresSeguros');
const { esEntornoDesarrollo } = require("../config/entorno");
const CODIGOS_CONECTIVIDAD = [
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ECONNRESET",
  "EPIPE",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "ERR_TLS_CERT_ALTNAME_INVALID",
];

function recolectarTexto(error, profundidad) {
  if (!error || profundidad <= 0) return "";
  let texto = "";
  if (typeof error === "string") return error + " ";
  if (error.message) texto += String(error.message) + " ";
  if (error.code) texto += String(error.code) + " ";
  if (error.details) texto += String(error.details) + " ";
  if (error.hint) texto += String(error.hint) + " ";
  if (error.cause) texto += recolectarTexto(error.cause, profundidad - 1);
  if (error.error && typeof error.error === "object") {
    texto += recolectarTexto(error.error, profundidad - 1);
  }
  return texto;
}

function recolectarCodigos(error, profundidad) {
  const codigos = [];
  let actual = error;
  let nivel = profundidad;
  while (actual && nivel > 0) {
    if (actual.code) codigos.push(String(actual.code));
    actual = actual.cause;
    nivel -= 1;
  }
  return codigos;
}

function esErrorConectividad(error) {
  if (!error) return false;
  const codigos = recolectarCodigos(error, 5);
  if (codigos.some((codigo) => CODIGOS_CONECTIVIDAD.includes(codigo))) {
    return true;
  }
  const texto = recolectarTexto(error, 5);
  return /certificate has expired|certificate not yet valid|fetch failed|unable to verify|self.signed|connrefused|enotfound|etimedout|eai_again|network error|failed to fetch|econnreset|socket hang up/i.test(
    texto,
  );
}

function esErrorPostgrest(error) {
  const codigos = recolectarCodigos(error, 5);
  return codigos.some(
    (codigo) => codigo.indexOf("PGRST") === 0 || /^42/.test(codigo),
  );
}

function codigoDiagnostico(error) {
  const codigos = recolectarCodigos(error, 5);
  const red = codigos.find((codigo) =>
    CODIGOS_CONECTIVIDAD.includes(codigo),
  );
  if (red) return red;
  if (codigos.length > 0) return codigos[0];
  const texto = recolectarTexto(error, 5);
  const incrustado = texto.match(
    /\b(CERT_HAS_EXPIRED|CERT_NOT_YET_VALID|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|ERR_TLS_CERT_ALTNAME_INVALID|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ECONNRESET|EPIPE|42501|42P01|PGRST\d+)\b/,
  );
  if (incrustado) return incrustado[1];
  return "DESCONOCIDO";
}

function respuestaConectividad(error) {
  registrarErrorInterno(error);
  return {
    exito: false,
    errores: [
      'Servicio temporalmente no disponible. Intenta nuevamente más tarde.',
    ],
    mensaje: "Error de conectividad con la base de datos",
  };
}

function respuestaBaseDatos(error) {
  registrarErrorInterno(error);
  // Falla segura: el texto técnico de la base solo se devuelve en desarrollo explícito.
  const detalle = esEntornoDesarrollo()
    ? ": " + recolectarTexto(error, 3).trim().slice(0, 300)
    : "";
  return {
    exito: false,
    errores: [
      "La base de datos rechazó la consulta (" +
        codigoDiagnostico(error) +
        ")" +
        detalle,
    ],
    mensaje: "Error de base de datos",
  };
}

function respuestaFalloDb(error) {
  if (esErrorPostgrest(error)) {
    return respuestaBaseDatos(error);
  }
  if (esErrorConectividad(error)) {
    return respuestaConectividad(error);
  }
  return null;
}

module.exports = {
  esErrorConectividad,
  esErrorPostgrest,
  codigoDiagnostico,
  respuestaFalloDb,
};
