const supabase = require("../config/supabase");
const EncryptUtils = require("../utils/encrypt");
const JwtUtils = require("../utils/jwt");
const Rol = require("../models/Rol");

class AuthService {
  static VERIFICACION_CORREO_HABILITADA = false;

  static VERIFICAR_ESTADO_USUARIO = false;

  async login(correo, password) {
    try {
      if (!correo || !password) {
        return {
          exito: false,
          errores: ["El correo y la contraseña son requeridos"],
          mensaje: "Error de validación",
        };
      }

      const { data: usuario, error } = await supabase
        .from("usuario")
        .select(
          `
                    ci,
                    nombre,
                    correo,
                    telefono,
                    contrasenia,
                    fecha_nac,
                    direccion,
                    experiencia,
                    rol_id_rol,
                    rol:rol_id_rol (
                        id_rol,
                        rol,
                        accesos
                    )
                `,
        )
        .eq("correo", correo)
        .maybeSingle();

      if (error) {
        console.error("Error en la consulta:", error);
        return {
          exito: false,
          errores: ["Error en la base de datos"],
          mensaje: "Autenticación fallida",
        };
      }

      if (!usuario) {
        console.log("Usuario no encontrado");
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
        console.log("Contraseña incorrecta");

        await this.registrarIntento(correo, false, "Contraseña incorrecta");
        return {
          exito: false,
          errores: ["Credenciales inválidas"],
          mensaje: "Autenticación fallida",
        };
      }

      if (!usuario.rol) {
        console.error("No se encontraron datos del rol");
        return {
          exito: false,
          errores: ["Error en la configuración del usuario"],
          mensaje: "Autenticación fallida",
        };
      }

      const rol = new Rol({
        id_rol: usuario.rol.id_rol,
        nombre: usuario.rol.rol,
        accesos: usuario.rol.accesos,
      });

      const accesosArray = rol.getAccesosArray();

      const usuarioSinPassword = {
        ci: usuario.ci,
        nombre: usuario.nombre,
        correo: usuario.correo,
        telefono: usuario.telefono,
        fecha_nac: usuario.fecha_nac,
        direccion: usuario.direccion,
        experiencia: usuario.experiencia,
        rol: {
          id: rol.id_rol,
          nombre: rol.nombre,
          accesos: accesosArray,
        },
      };

      const token = JwtUtils.generarToken({
        ci: usuario.ci,
        correo: usuario.correo,
        nombre: usuario.nombre,
        rol: {
          id: rol.id_rol,
          nombre: rol.nombre,
        },
      });

      await this.registrarIntento(correo, true, "Login exitoso");

      return {
        exito: true,
        mensaje: "Login exitoso",
        data: {
          usuario: usuarioSinPassword,
          token: token,
          expira_en: "24 horas",
        },
      };
    } catch (error) {
      console.error("Error inesperado en login:", error);
      await this.registrarIntento(correo, false, error.message);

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
      const { data, error } = await supabase
        .from("usuario")
        .select(
          `
                    rol:rol_id_rol (
                        id_rol,
                        rol,
                        accesos
                    )
                `,
        )
        .eq("ci", ci)
        .single();

      if (error || !data) {
        return {
          exito: false,
          errores: ["Usuario no encontrado"],
          mensaje: "Error al obtener permisos",
        };
      }

      const rol = new Rol({
        id_rol: data.rol.id_rol,
        nombre: data.rol.rol,
        accesos: data.rol.accesos,
      });

      return {
        exito: true,
        data: {
          rol: {
            id: rol.id_rol,
            nombre: rol.nombre,
            accesos: rol.getAccesosArray(),
          },
        },
        mensaje: "Permisos obtenidos exitosamente",
      };
    } catch (error) {
      console.error("Error al obtener permisos:", error);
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
                    nombre,
                    correo,
                    telefono,
                    fecha_nac,
                    direccion,
                    experiencia,
                    rol:rol_id_rol (
                        id_rol,
                        rol,
                        accesos
                    )
                `,
        )
        .eq("ci", decoded.ci)
        .single();

      if (error || !usuario) {
        return {
          exito: false,
          errores: ["Usuario no activo o no encontrado"],
          mensaje: "No autorizado",
        };
      }

      const rol = new Rol({
        id_rol: usuario.rol.id_rol,
        nombre: usuario.rol.rol,
        accesos: usuario.rol.accesos,
      });

      const usuarioData = {
        ci: usuario.ci,
        nombre: usuario.nombre,
        correo: usuario.correo,
        telefono: usuario.telefono,
        fecha_nac: usuario.fecha_nac,
        direccion: usuario.direccion,
        experiencia: usuario.experiencia,
        rol: {
          id: rol.id_rol,
          nombre: rol.nombre,
          accesos: rol.getAccesosArray(),
        },
      };

      return {
        exito: true,
        mensaje: "Token válido",
        data: usuarioData,
      };
    } catch (error) {
      console.error("Error al verificar token:", error);
      return {
        exito: false,
        errores: ["Error al verificar token"],
        mensaje: "Error interno del servidor",
      };
    }
  }
}

module.exports = new AuthService();
