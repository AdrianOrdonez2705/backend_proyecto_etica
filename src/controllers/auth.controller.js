const authService = require("../services/auth.service");
const { obtenerIpCliente } = require("../utils/ip");
const { registrarEvento } = require('../services/eventos.service');
const JwtUtils = require('../utils/jwt');
const { puedeConsultarLogs } = require('../services/osi.service');
const sesionService = require('../services/sesion.service');

function registrarSesion(resultado) {
  const token = resultado.exito ? resultado.data?.token : null;
  const identidad = token ? (JwtUtils.verificarTokenSesion(token) || JwtUtils.verificarTokenCambio(token)) : null;
  if (identidad) void registrarEvento(identidad.alcance === 'sesion' ? 'SESION_INICIADA' : 'CAMBIO_CONTRASENIA_REQUERIDO', { origen: 'autenticacion', actorCi: identidad.ci });
}

class AuthController {
  async login(req, res) {
    try {
      const identificador = req.body.login_id || req.body.correo;
      const { password } = req.body;

      if (!identificador || !password) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["El Login ID y la contraseña son requeridos"],
        });
      }

      const ip = obtenerIpCliente(req);
      const resultado = await authService.login(identificador, password, ip);
      if (resultado.exito && resultado.data?.mfa_requerido) void registrarEvento('MFA_PENDIENTE', { origen: 'autenticacion', actorCi: null, identificador, ip });

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      } else {
        let estado = 401;
        if (
          resultado.codigo === "CUENTA_BLOQUEADA" ||
          resultado.codigo === "IP_BLOQUEADA" ||
          resultado.mensaje === "Demasiados intentos fallidos"
        ) {
          estado = 429;
        } else if (
          resultado.mensaje ===
            "No se pudo enviar el código de verificación" ||
          resultado.mensaje === "Error de conectividad con la base de datos"
        ) {
          estado = 503;
        } else if (resultado.mensaje === "Error de base de datos") {
          estado = 500;
        }

        const cuerpo = {
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        };
        if (resultado.codigo) cuerpo.codigo = resultado.codigo;
        if (resultado.data) cuerpo.data = resultado.data;

        if (
          estado === 429 &&
          resultado.data?.retry_after_segundos
        ) {
          res.set("Retry-After", String(resultado.data.retry_after_segundos));
        }

        return res.status(estado).json(cuerpo);
      }
    } catch (error) {
      console.error("Error en controlador login:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async verificarCodigo(req, res) {
    try {
      const { desafio_id, codigo } = req.body;

      if (!desafio_id || !codigo) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["El desafío y el código son requeridos"],
        });
      }

      const ip = obtenerIpCliente(req);
      const resultado = await authService.verificarDesafio(
        desafio_id,
        codigo,
        ip,
      );
      registrarSesion(resultado);
      if (!resultado.exito && resultado.mensaje === 'Autenticación fallida') void registrarEvento('MFA_RECHAZADO', { origen: 'autenticacion', actorCi: null, ip, metadatos: { codigo: 'DESAFIO_INVALIDO' } });

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      } else {
        let estado = 401;
        if (
          resultado.mensaje === "Error de conectividad con la base de datos"
        ) {
          estado = 503;
        } else if (resultado.mensaje === "Error de base de datos") {
          estado = 500;
        }

        const cuerpo = {
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        };
        if (resultado.codigo) cuerpo.codigo = resultado.codigo;
        if (resultado.data) cuerpo.data = resultado.data;

        return res.status(estado).json(cuerpo);
      }
    } catch (error) {
      console.error("Error en controlador verificarCodigo:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async reenviarCodigo(req, res) {
    try {
      const { desafio_id } = req.body;

      if (!desafio_id) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["El desafío es requerido"],
        });
      }

      const resultado = await authService.reenviarCodigo(desafio_id);
      if (resultado.exito) void registrarEvento('MFA_REENVIADO', { origen: 'autenticacion', actorCi: null });

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      } else {
        let estado = 401;
        if (
          resultado.mensaje === "Error de conectividad con la base de datos"
        ) {
          estado = 503;
        } else if (resultado.mensaje === "Error de base de datos") {
          estado = 500;
        } else if (
          resultado.errores.includes(
            "Espera antes de solicitar un nuevo código",
          )
        ) {
          estado = 429;
        }
        return res.status(estado).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        });
      }
    } catch (error) {
      console.error("Error en controlador reenviarCodigo:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async cambiarContrasenia(req, res) {
    try {
      const { actual, nueva } = req.body;

      if (!actual || !nueva) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["La contraseña actual y la nueva son requeridas"],
        });
      }

      const resultado = await authService.cambiarContrasenia(
        req.usuario.ci,
        actual,
        nueva,
      );
      if (resultado.exito) void registrarEvento('CONTRASENIA_CAMBIADA', { origen: 'autenticacion' });

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      } else {
        let estado = 401;
        if (resultado.codigo === "CAMBIO_CONFLICTIVO") {
          estado = 409;
        } else if (resultado.codigo === "USUARIO_NO_ENCONTRADO") {
          estado = 404;
        } else if (
          resultado.mensaje === "Error de conectividad con la base de datos"
        ) {
          estado = 503;
        } else if (resultado.mensaje === "Error de base de datos") {
          estado = 500;
        } else if (resultado.mensaje === "Error de validación") {
          estado = 400;
        }

        const cuerpo = {
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        };
        if (resultado.codigo) cuerpo.codigo = resultado.codigo;

        return res.status(estado).json(cuerpo);
      }
    } catch (error) {
      console.error("Error en controlador cambiarContrasenia:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async cambiarContraseniaVencida(req, res) {
    try {
      const { nueva } = req.body;

      if (!nueva) {
        return res.status(400).json({
          exito: false,
          mensaje: "Error de validación",
          errores: ["La nueva contraseña es requerida"],
        });
      }

      const resultado = await authService.cambiarContraseniaVencida(
        req.usuario.ci,
        nueva,
        req.usuario.pwd_ts,
      );
      if (resultado.exito) {
        void registrarEvento('CONTRASENIA_CAMBIADA', { origen: 'autenticacion', actorCi: req.usuario.ci });
        registrarSesion(resultado);
      }

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      }

      let estado = 400;
      if (
        resultado.codigo === "CONTRASENIA_YA_ACTUALIZADA" ||
        resultado.codigo === "CAMBIO_CONFLICTIVO"
      ) {
        estado = 409;
      } else if (resultado.codigo === "USUARIO_NO_ENCONTRADO") {
        estado = 404;
      } else if (resultado.codigo === "USUARIO_SIN_ROL") {
        estado = 500;
      } else if (
        resultado.mensaje === "Error de conectividad con la base de datos"
      ) {
        estado = 503;
      } else if (
        resultado.mensaje === "Error de base de datos" ||
        resultado.mensaje === "Error interno del servidor"
      ) {
        estado = 500;
      }

      const cuerpo = {
        exito: false,
        mensaje: resultado.mensaje,
        errores: resultado.errores,
      };
      if (resultado.codigo) cuerpo.codigo = resultado.codigo;

      return res.status(estado).json(cuerpo);
    } catch (error) {
      console.error("Error en controlador cambiarContraseniaVencida:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async estadoContrasenia(req, res) {
    try {
      const resultado = await authService.estadoContrasenia(req.usuario.ci);

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      }

      return res.status(404).json({
        exito: false,
        mensaje: resultado.mensaje,
        errores: resultado.errores,
      });
    } catch (error) {
      console.error("Error en controlador estadoContrasenia:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async obtenerPermisos(req, res) {
    try {
      const { ci } = req.usuario;

      const resultado = await authService.obtenerPermisosUsuario(ci);

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      } else {
        return res.status(404).json({
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        });
      }
    } catch (error) {
      console.error("Error en controlador obtenerPermisos:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async verificarToken(req, res) {
    try {
      const token = JwtUtils.extraerBearer(req);

      if (!token) {
        return res.status(401).json({
          exito: false,
          mensaje: "No autorizado",
          errores: [req.headers.authorization ? "Formato de token inválido" : "Token no proporcionado"],
        });
      }

      const resultado = await authService.verificarToken(token);

      if (resultado.exito) {
        // La capacidad no depende de permisos locales o del rol incluido en el JWT.
        // Una falla de la consulta OSI deniega los logs sin invalidar una sesión válida.
        try {
          resultado.data.puede_consultar_logs = await puedeConsultarLogs(JwtUtils.verificarTokenSesion(token));
        } catch {
          resultado.data.puede_consultar_logs = false;
        }
      }

      if (resultado.exito) {
        return res.status(200).json({
          exito: true,
          mensaje: resultado.mensaje,
          data: resultado.data,
        });
      } else {
        const cuerpo = {
          exito: false,
          mensaje: resultado.mensaje,
          errores: resultado.errores,
        };
        if (resultado.codigo) cuerpo.codigo = resultado.codigo;
        return res.status(401).json(cuerpo);
      }
    } catch (error) {
      console.error("Error en controlador verificarToken:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }

  async logout(req, res) {
    try {
      const token = JwtUtils.extraerBearer(req);
      const identidad = token ? JwtUtils.verificarTokenSesion(token) : null;
      if (identidad) {
        // Revoca este token y cualquier otro emitido antes del cierre.
        await sesionService.invalidarSesiones(identidad.ci);
        void registrarEvento('CIERRE_SOLICITADO', { origen: 'autenticacion', actorCi: identidad.ci });
      }
      return res.status(200).json({
        exito: true,
        mensaje: "Sesión cerrada exitosamente",
      });
    } catch (error) {
      console.error("Error en logout:", error);
      return res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: ["Ocurrió un error inesperado"],
      });
    }
  }
}

module.exports = new AuthController();
