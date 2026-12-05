const jwt = require("jsonwebtoken");
const sesionService = require("../services/sesion.service");

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_CAMBIO_SECRET = process.env.JWT_CAMBIO_SECRET;
const JWT_EXPIRES_IN = "24h";
const JWT_CAMBIO_EXPIRES_IN = "10m";
const ISSUER = "sixseven-backend";
const AUDIENCIA_SESION = "sesion";
const AUDIENCIA_CAMBIO = "cambio_contrasenia";

// Solo se acepta "Bearer <header>.<payload>.<firma>" (base64url).
const BEARER_REGEX =
  /^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET es obligatorio");
}
if (!JWT_CAMBIO_SECRET || JWT_CAMBIO_SECRET.length < 32) {
  throw new Error("JWT_CAMBIO_SECRET es obligatorio y requiere al menos 32 caracteres");
}
if (JWT_CAMBIO_SECRET === JWT_SECRET) {
  throw new Error("JWT_CAMBIO_SECRET debe ser distinto de JWT_SECRET");
}

function responderNoAutorizado(res, errores, codigo) {
  const cuerpo = { exito: false, mensaje: "No autorizado", errores };
  if (codigo) cuerpo.codigo = codigo;
  return res.status(401).json(cuerpo);
}

function verificarCon(token, secreto, audiencia) {
  try {
    if (typeof token !== "string" || !token) return null;
    const decoded = jwt.verify(token, secreto, {
      algorithms: ["HS256"],
      audience: audiencia,
      issuer: ISSUER,
    });
    // `alcance` se mantiene por compatibilidad y como segunda comprobación.
    if (decoded.alcance !== audiencia) return null;
    return decoded;
  } catch (error) {
    return null;
  }
}

async function sesionVigente(decoded) {
  try {
    return (await sesionService.validarSesion(decoded)) === true;
  } catch (error) {
    // Falla cerrada: si no se puede revalidar, la sesión no es válida.
    return false;
  }
}

class JwtUtils {
  static extraerBearer(req) {
    const cabecera = req?.headers?.authorization;
    if (typeof cabecera !== "string") return null;
    const coincidencia = BEARER_REGEX.exec(cabecera);
    return coincidencia ? coincidencia[1] : null;
  }

  static generarToken(usuario) {
    try {
      return jwt.sign({ ci: usuario.ci, alcance: AUDIENCIA_SESION }, JWT_SECRET, {
        expiresIn: JWT_EXPIRES_IN,
        audience: AUDIENCIA_SESION,
        issuer: ISSUER,
      });
    } catch (error) {
      console.error("Error al generar token:", error.message);
      throw new Error("Error al generar token de autenticación");
    }
  }

  static generarTokenCambioContrasenia(usuario) {
    try {
      return jwt.sign(
        {
          ci: usuario.ci,
          alcance: AUDIENCIA_CAMBIO,
          pwd_ts: usuario.contrasenia_actualizada_en,
        },
        JWT_CAMBIO_SECRET,
        {
          expiresIn: JWT_CAMBIO_EXPIRES_IN,
          audience: AUDIENCIA_CAMBIO,
          issuer: ISSUER,
        },
      );
    } catch (error) {
      console.error("Error al generar token de cambio de contraseña:", error.message);
      throw new Error("Error al generar token de autenticación");
    }
  }

  static verificarTokenSesion(token) {
    return verificarCon(token, JWT_SECRET, AUDIENCIA_SESION);
  }

  static verificarTokenCambio(token) {
    return verificarCon(token, JWT_CAMBIO_SECRET, AUDIENCIA_CAMBIO);
  }

  static async verificarTokenMiddleware(req, res, next) {
    if (!req.headers.authorization) {
      return responderNoAutorizado(res, ["Token no proporcionado"]);
    }

    const token = JwtUtils.extraerBearer(req);
    if (!token) {
      return responderNoAutorizado(res, ["Formato de token inválido"]);
    }

    const decoded = JwtUtils.verificarTokenSesion(token);
    if (!decoded) {
      return responderNoAutorizado(res, ["Token inválido o expirado"]);
    }

    if (!(await sesionVigente(decoded))) {
      return responderNoAutorizado(res, ["Sesión inválida o revocada"], "SESION_INVALIDA");
    }

    req.usuario = decoded;
    require("./auditContext").establecerActor(decoded.ci);
    next();
  }

  static async verificarTokenCambioContraseniaMiddleware(req, res, next) {
    if (!req.headers.authorization) {
      return responderNoAutorizado(res, ["Token no proporcionado"], "TOKEN_CAMBIO_INVALIDO");
    }

    const token = JwtUtils.extraerBearer(req);
    if (!token) {
      return responderNoAutorizado(res, ["Formato de token inválido"], "TOKEN_CAMBIO_INVALIDO");
    }

    const decoded = JwtUtils.verificarTokenCambio(token);
    if (!decoded) {
      return responderNoAutorizado(
        res,
        ["Token de cambio de contraseña inválido o expirado"],
        "TOKEN_CAMBIO_INVALIDO",
      );
    }

    if (!(await sesionVigente(decoded))) {
      return responderNoAutorizado(res, ["Sesión inválida o revocada"], "SESION_INVALIDA");
    }

    req.usuario = decoded;
    next();
  }
}

module.exports = JwtUtils;
