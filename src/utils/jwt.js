const jwt = require("jsonwebtoken");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "localhost-dev-secret";
const JWT_EXPIRES_IN = "24h";
const JWT_CAMBIO_EXPIRES_IN = "10m";

if (!process.env.JWT_SECRET) {
  console.warn(
    "[localhost] JWT_SECRET no configurado, usando valor por defecto solo para desarrollo.",
  );
}

class JwtUtils {
  static generarToken(usuario) {
    try {
      const payload = {
        ci: usuario.ci,
        correo: usuario.correo,
        nombre: usuario.nombre,
        rol: usuario.rol,
        alcance: "sesion",
      };

      const token = jwt.sign(payload, JWT_SECRET, {
        expiresIn: JWT_EXPIRES_IN,
      });

      return token;
    } catch (error) {
      console.error("Error al generar token:", error);
      throw new Error("Error al generar token de autenticación");
    }
  }

  static generarTokenCambioContrasenia(usuario) {
    try {
      const payload = {
        ci: usuario.ci,
        correo: usuario.correo,
        nombre: usuario.nombre,
        rol: usuario.rol,
        alcance: "cambio_contrasenia",
        pwd_ts: usuario.contrasenia_actualizada_en,
      };

      return jwt.sign(payload, JWT_SECRET, {
        expiresIn: JWT_CAMBIO_EXPIRES_IN,
      });
    } catch (error) {
      console.error("Error al generar token de cambio de contraseña:", error);
      throw new Error("Error al generar token de autenticación");
    }
  }

  static verificarToken(token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      return decoded;
    } catch (error) {
      console.error("Error al verificar token:", error);
      return null;
    }
  }

  static verificarTokenMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        exito: false,
        mensaje: "No autorizado",
        errores: ["Token no proporcionado"],
      });
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        exito: false,
        mensaje: "No autorizado",
        errores: ["Formato de token inválido"],
      });
    }

    const decoded = JwtUtils.verificarToken(token);

    if (!decoded) {
      return res.status(401).json({
        exito: false,
        mensaje: "No autorizado",
        errores: ["Token inválido o expirado"],
      });
    }

    if (decoded.alcance === "cambio_contrasenia") {
      return res.status(403).json({
        exito: false,
        mensaje: "Cambio de contraseña requerido",
        errores: ["Debes cambiar tu contraseña antes de continuar"],
        codigo: "CAMBIO_CONTRASENIA_REQUERIDO",
      });
    }

    req.usuario = decoded;
    next();
  }

  static verificarTokenCambioContraseniaMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        exito: false,
        mensaje: "No autorizado",
        errores: ["Token no proporcionado"],
        codigo: "TOKEN_CAMBIO_INVALIDO",
      });
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        exito: false,
        mensaje: "No autorizado",
        errores: ["Formato de token inválido"],
        codigo: "TOKEN_CAMBIO_INVALIDO",
      });
    }

    const decoded = JwtUtils.verificarToken(token);

    if (!decoded || decoded.alcance !== "cambio_contrasenia") {
      return res.status(401).json({
        exito: false,
        mensaje: "No autorizado",
        errores: ["Token de cambio de contraseña inválido o expirado"],
        codigo: "TOKEN_CAMBIO_INVALIDO",
      });
    }

    req.usuario = decoded;
    next();
  }
}

module.exports = JwtUtils;
