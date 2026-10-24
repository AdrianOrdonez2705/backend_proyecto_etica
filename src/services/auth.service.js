const supabase = require("../config/supabase");
const EncryptUtils = require("../utils/encrypt");
const JwtUtils = require("../utils/jwt");
const PasswordUtils = require("../utils/password");
const Usuario = require("../models/Usuario");
const permisoService = require("./permiso.service");
const mfaService = require("./mfa.service");
const Mfa = require("../utils/mfa");
const { respuestaFalloDb } = require("../utils/dbErrors");
const intentosLogin = require("./loginAttempt.service");

const SELECT_USUARIO_SESION = `
  ci,
  login_id,
  nombre,
  apellido_paterno,
  apellido_materno,
  correo,
  telefono,
  contrasenia,
  fecha_nac,
  direccion,
  experiencia,
  estado,
  rol_id_rol,
  rol:rol_id_rol (
    id_rol,
    rol
  )
`;

function respuestaCuentaBloqueada(estado) {
  return {
    exito: false,
    mensaje: "Demasiados intentos fallidos",
    errores: [
      "La cuenta está bloqueada temporalmente por demasiados intentos fallidos.",
    ],
    codigo: "CUENTA_BLOQUEADA",
    data: {
      bloqueado: true,
      bloqueado_hasta: estado.bloqueado_hasta || null,
      retry_after_segundos: estado.retry_after_segundos || 0,
      intentos_restantes: 0,
    },
  };
}

function respuestaIPBloqueada(estado) {
  return {
    exito: false,
    mensaje: "Demasiados intentos desde esta red",
    errores: [
      "Se alcanzó el límite de intentos desde esta dirección IP. Espera unos minutos.",
    ],
    codigo: "IP_BLOQUEADA",
    data: {
      bloqueado: true,
      retry_after_segundos: estado.retry_after_segundos || 900,
      intentos_restantes: 0,
    },
  };
}

function respuestaIntentoFallido(resultado) {
  if (resultado && resultado.bloqueado) {
    return respuestaCuentaBloqueada(resultado);
  }
  return {
    exito: false,
    mensaje: "Autenticación fallida",
    errores: ["Credenciales inválidas"],
    data: {
      intentos_restantes:
        typeof resultado?.intentos_restantes === "number"
          ? resultado.intentos_restantes
          : null,
    },
  };
}

class AuthService {
  async buscarPorIdentificador(identificador) {
    const valor = String(identificador || "").trim();
    if (!valor) return null;

    const porLogin = await supabase
      .from("usuario")
      .select(SELECT_USUARIO_SESION)
      .eq("login_id", valor)
      .maybeSingle();

    if (porLogin.error) throw porLogin.error;
    if (porLogin.data) return porLogin.data;

    const porCorreo = await supabase
      .from("usuario")
      .select(SELECT_USUARIO_SESION)
      .eq("correo", valor)
      .maybeSingle();

    if (porCorreo.error) throw porCorreo.error;
    return porCorreo.data;
  }

  armarUsuarioSesion(usuario, permisos) {
    return {
      ci: usuario.ci,
      login_id: usuario.login_id,
      nombre: usuario.nombre,
      apellido_paterno: usuario.apellido_paterno,
      apellido_materno: usuario.apellido_materno,
      nombre_completo: Usuario.nombreCompleto(usuario),
      correo: usuario.correo,
      telefono: usuario.telefono,
      fecha_nac: usuario.fecha_nac,
      direccion: usuario.direccion,
      experiencia: usuario.experiencia,
      rol: {
        id: usuario.rol.id_rol,
        nombre: usuario.rol.rol,
      },
      permisos,
    };
  }

  async login(identificador, password, ip = "desconocida") {
    try {
      if (!identificador || !password) {
        return {
          exito: false,
          errores: ["El Login ID y la contraseña son requeridos"],
          mensaje: "Error de validación",
        };
      }

      intentosLogin
        .purgarAntiguos()
        .catch((e) => console.error("Purga de intentos:", e));

      const ipEstado = await intentosLogin.ipBloqueada(ip);
      if (ipEstado.bloqueado) {
        return respuestaIPBloqueada(ipEstado);
      }

      const usuario = await this.buscarPorIdentificador(identificador);
      const loginKey = intentosLogin.normalizarLoginId(
        usuario ? usuario.login_id : identificador,
      );

      const bloqueo = await intentosLogin.estadoBloqueo(loginKey, ip);
      if (bloqueo.bloqueado) {
        return respuestaCuentaBloqueada(bloqueo);
      }

      if (!usuario || usuario.estado === false) {
        const resultado = await intentosLogin.registrarFallo({
          loginId: loginKey,
          usuarioCi: usuario ? usuario.ci : null,
          ip,
          motivo: "Usuario no válido",
        });
        return respuestaIntentoFallido(resultado);
      }

      const passwordValida = await EncryptUtils.comparePassword(
        password,
        usuario.contrasenia,
      );

      if (!passwordValida) {
        const resultado = await intentosLogin.registrarFallo({
          loginId: loginKey,
          usuarioCi: usuario.ci,
          ip,
          motivo: "Contraseña incorrecta",
        });
        return respuestaIntentoFallido(resultado);
      }

      if (!usuario.rol) {
        const resultado = await intentosLogin.registrarFallo({
          loginId: loginKey,
          usuarioCi: usuario.ci,
          ip,
          motivo: "Usuario sin rol configurado",
        });
        return respuestaIntentoFallido(resultado);
      }

      await intentosLogin.registrarExito({
        loginId: loginKey,
        usuarioCi: usuario.ci,
        ip,
        motivo: "Credenciales válidas, MFA pendiente",
      });

      let desafio;
      try {
        desafio = await mfaService.crearDesafio(usuario);
      } catch (errorEnvio) {
        console.error("No se pudo enviar el código de verificación:", errorEnvio);
        return {
          exito: false,
          errores: ["Servicio de correo no disponible"],
          mensaje: "No se pudo enviar el código de verificación",
        };
      }

      return {
        exito: true,
        mensaje: "Código de verificación enviado a tu correo",
        data: {
          mfa_requerido: true,
          desafio_id: desafio.desafio_id,
          correo_destino: Mfa.enmascararCorreo(usuario.correo),
        },
      };
    } catch (error) {
      console.error("Error inesperado en login:", error);

      const falloDb = respuestaFalloDb(error);
      if (falloDb) {
        return falloDb;
      }

      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al procesar la solicitud",
      };
    }
  }

  async verificarDesafio(desafioId, codigo, ip = "desconocida") {
    try {
      const usuario = await mfaService.verificarCodigo(desafioId, codigo);

      if (!usuario.rol) {
        return {
          exito: false,
          errores: ["Error en la configuración del usuario"],
          mensaje: "Autenticación fallida",
        };
      }

      const permisos = await permisoService.permisosDeRol(
        usuario.rol_id_rol,
      );

      const usuarioSesion = this.armarUsuarioSesion(usuario, permisos);

      const token = JwtUtils.generarToken({
        ci: usuario.ci,
        login_id: usuario.login_id,
        nombre: usuario.nombre,
        rol: {
          id: usuario.rol.id_rol,
          nombre: usuario.rol.rol,
        },
        permisos,
      });

      await intentosLogin
        .registrarExito({
          loginId: usuario.login_id,
          usuarioCi: usuario.ci,
          ip,
          motivo: "MFA verificado, login exitoso",
        })
        .catch((errorIntento) => {
          console.error(
            "No se pudo registrar el login exitoso:",
            errorIntento,
          );
        });

      return {
        exito: true,
        mensaje: "Login exitoso",
        data: {
          usuario: usuarioSesion,
          token,
          expira_en: "24 horas",
        },
      };
    } catch (error) {
      const falloDb = respuestaFalloDb(error);
      if (falloDb) {
        return falloDb;
      }
      if (error.status === 400 || error.status === 401) {
        return {
          exito: false,
          errores: [error.message],
          mensaje: "Autenticación fallida",
        };
      }
      console.error("Error inesperado en verificarDesafio:", error);
      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al procesar la solicitud",
      };
    }
  }

  async reenviarCodigo(desafioId) {
    try {
      const desafio = await mfaService.reenviarCodigo(desafioId);
      return {
        exito: true,
        mensaje: "Código de verificación reenviado a tu correo",
        data: {
          mfa_requerido: true,
          desafio_id: desafio.desafio_id,
        },
      };
    } catch (error) {
      const falloDb = respuestaFalloDb(error);
      if (falloDb) {
        return falloDb;
      }
      if (error.status === 400 || error.status === 401 || error.status === 429) {
        return {
          exito: false,
          errores: [error.message],
          mensaje: "No se pudo reenviar el código",
        };
      }
      console.error("Error inesperado en reenviarCodigo:", error);
      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al procesar la solicitud",
      };
    }
  }

  async cambiarContrasenia(ci, actual, nueva) {
    try {
      if (!actual || !nueva) {
        return {
          exito: false,
          errores: ["La contraseña actual y la nueva son requeridas"],
          mensaje: "Error de validación",
        };
      }

      const { data: usuario, error } = await supabase
        .from("usuario")
        .select("ci, contrasenia, estado")
        .eq("ci", String(ci))
        .maybeSingle();

      if (error) throw error;
      if (!usuario || usuario.estado === false) {
        return {
          exito: false,
          errores: ["Usuario no encontrado"],
          mensaje: "Error al cambiar la contraseña",
        };
      }

      const actualValida = await EncryptUtils.comparePassword(
        actual,
        usuario.contrasenia,
      );

      if (!actualValida) {
        return {
          exito: false,
          errores: ["La contraseña actual no es correcta"],
          mensaje: "Error al cambiar la contraseña",
        };
      }

      const validacion = PasswordUtils.validarPolitica(nueva);
      if (!validacion.valida) {
        return {
          exito: false,
          errores: validacion.errores,
          mensaje: "Error de validación",
        };
      }

      const hash = await EncryptUtils.hashPassword(nueva);

      const { error: errorActualizar } = await supabase
        .from("usuario")
        .update({ contrasenia: hash })
        .eq("ci", String(ci));

      if (errorActualizar) throw errorActualizar;

      return {
        exito: true,
        mensaje: "Contraseña actualizada exitosamente",
      };
    } catch (error) {
      console.error("Error inesperado en cambiarContrasenia:", error);
      const falloDb = respuestaFalloDb(error);
      if (falloDb) {
        return falloDb;
      }
      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al procesar la solicitud",
      };
    }
  }

  async obtenerPermisosUsuario(ci) {
    try {
      const { data: usuario, error } = await supabase
        .from("usuario")
        .select(
          `
          rol:rol_id_rol (
            id_rol,
            rol
          )
        `,
        )
        .eq("ci", String(ci))
        .single();

      if (error || !usuario || !usuario.rol) {
        return {
          exito: false,
          errores: ["Usuario no encontrado"],
          mensaje: "Error al obtener permisos",
        };
      }

      const permisos = await permisoService.permisosDeRol(
        usuario.rol.id_rol,
      );

      return {
        exito: true,
        data: {
          rol: {
            id: usuario.rol.id_rol,
            nombre: usuario.rol.rol,
            permisos,
          },
        },
        mensaje: "Permisos obtenidos exitosamente",
      };
    } catch (error) {
      console.error("Error al obtener permisos:", error);
      const falloDb = respuestaFalloDb(error);
      if (falloDb) {
        return falloDb;
      }
      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al obtener permisos",
      };
    }
  }

  async verificarToken(token) {
    try {
      const decoded = JwtUtils.verificarToken(token);

      if (!decoded) {
        return {
          exito: false,
          errores: ["Token inválido o expirado"],
          mensaje: "No autorizado",
        };
      }

      const { data: usuario, error } = await supabase
        .from("usuario")
        .select(
          `
          ci,
          login_id,
          nombre,
          apellido_paterno,
          apellido_materno,
          correo,
          telefono,
          fecha_nac,
          direccion,
          experiencia,
          estado,
          rol_id_rol,
          rol:rol_id_rol (
            id_rol,
            rol
          )
        `,
        )
        .eq("ci", decoded.ci)
        .single();

      if (error || !usuario || usuario.estado === false) {
        return {
          exito: false,
          errores: ["Usuario no activo o no encontrado"],
          mensaje: "No autorizado",
        };
      }

      if (!usuario.rol) {
        return {
          exito: false,
          errores: ["Error en la configuración del usuario"],
          mensaje: "No autorizado",
        };
      }

      const permisos = await permisoService.permisosDeRol(
        usuario.rol_id_rol,
      );

      return {
        exito: true,
        mensaje: "Token válido",
        data: this.armarUsuarioSesion(usuario, permisos),
      };
    } catch (error) {
      console.error("Error al verificar token:", error);
      const falloDb = respuestaFalloDb(error);
      if (falloDb) {
        return falloDb;
      }
      return {
        exito: false,
        errores: ["Error al verificar token"],
        mensaje: "Error interno del servidor",
      };
    }
  }
}

module.exports = new AuthService();
