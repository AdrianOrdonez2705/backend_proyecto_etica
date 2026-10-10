const jwt = require("jsonwebtoken");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "localhost-dev-secret";
const JWT_EXPIRES_IN = "24h";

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

    req.usuario = decoded;
    next();
  }
}

module.exports = JwtUtils;
