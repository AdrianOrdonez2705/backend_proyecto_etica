const supabase = require("../config/supabase");
const EncryptUtils = require("../utils/encrypt");
const JwtUtils = require("../utils/jwt");
const PasswordUtils = require("../utils/password");
const Usuario = require("../models/Usuario");
const permisoService = require("./permiso.service");
const mfaService = require("./mfa.service");
const Mfa = require("../utils/mfa");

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
  return {
    exito: false,
    errores: [
      "No se pudo conectar con la base de datos (" +
        codigoDiagnostico(error) +
        "). Revisa la hora del sistema y SUPABASE_URL.",
    ],
    mensaje: "Error de conectividad con la base de datos",
  };
}

function respuestaBaseDatos(error) {
  const texto = recolectarTexto(error, 3).trim().slice(0, 300);
  return {
    exito: false,
    errores: [
      "La base de datos rechazó la consulta (" +
        codigoDiagnostico(error) +
        "): " +
        texto,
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

  async login(identificador, password) {
    try {
      if (!identificador || !password) {
        return {
          exito: false,
          errores: ["El Login ID y la contraseña son requeridos"],
          mensaje: "Error de validación",
        };
      }

      const usuario = await this.buscarPorIdentificador(identificador);

      if (!usuario || usuario.estado === false) {
        await this.registrarIntento(identificador, false, "Usuario no válido");
        return {
          exito: false,
          errores: ["Credenciales inválidas"],
          mensaje: "Autenticación fallida",
        };
      }

      const passwordValida = await EncryptUtils.comparePassword(
        password,
        usuario.contrasenia,
      );

      if (!passwordValida) {
        await this.registrarIntento(
          usuario.login_id,
          false,
          "Contraseña incorrecta",
        );
        return {
          exito: false,
          errores: ["Credenciales inválidas"],
          mensaje: "Autenticación fallida",
        };
      }

      if (!usuario.rol) {
        return {
          exito: false,
          errores: ["Error en la configuración del usuario"],
          mensaje: "Autenticación fallida",
        };
      }

      let desafio;
      try {
        desafio = await mfaService.crearDesafio(usuario);
      } catch (errorEnvio) {
        await this.registrarIntento(
          usuario.login_id,
          false,
          "Fallo el envío del código",
        );
        return {
          exito: false,
          errores: ["Servicio de correo no disponible"],
          mensaje: "No se pudo enviar el código de verificación",
        };
      }

      await this.registrarIntento(
        usuario.login_id,
        true,
        "Credenciales válidas, código enviado",
      );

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
      await this.registrarIntento(identificador, false, error.message);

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

  async verificarDesafio(desafioId, codigo) {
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

      await this.registrarIntento(
        usuario.login_id,
        true,
        "MFA verificado, login exitoso",
      );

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

  async registrarIntento(identificador, exitoso, detalle = "") {
    try {
      console.log(`[LOGIN] ${new Date().toISOString()}`);
      console.log(`  Usuario: ${identificador}`);
      console.log(`  Exitoso: ${exitoso ? "SÍ" : "NO"}`);
      if (detalle) console.log(`  Detalle: ${detalle}`);
    } catch (error) {
      console.error("Error al registrar intento:", error);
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
