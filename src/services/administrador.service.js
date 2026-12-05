const { obtenerClientePrivado } = require("../config/supabasePrivado");

const EncryptUtils = require("../utils/encrypt");
const LoginId = require("../utils/loginId");
const PasswordUtils = require("../utils/password");
const { crearUsuarioAuditado } = require('./auditoriaPrivilegios.service');
const { invalidarSesiones } = require("./sesion.service");
const { procesarCambioCorreo, correoCambio } = require("./cambioCorreo.service");

// Privacidad por defecto: el listado solo devuelve lo mínimo.
const SELECT_LISTADO =
  "ci, login_id, nombre, apellido_paterno, apellido_materno, correo, estado, rol_id_rol";
// Columnas devueltas tras editar o eliminar. Nunca incluir `contrasenia`.
const SELECT_DETALLE =
  "ci, rol_id_rol, nombre, apellido_paterno, apellido_materno, login_id, correo, telefono, fecha_nac, direccion, estado";

async function idRolAdministrador() {
  const { data, error } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol")
    .eq("rol", "administrador")
    .single();
  if (error) throw error;
  return data.id_rol;
}

async function existeLoginId(loginId) {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci")
    .eq("login_id", loginId)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

class AdministradorService {
  async registrarAdministrador(datosAdministrador) {
    try {
      const {
        ci,
        nombre,
        apellido_paterno,
        apellido_materno,
        correo,
        telefono,
        fecha_nac,
        direccion,
      } = datosAdministrador;

      const faltantes = [];
      if (!ci) faltantes.push("ci");
      if (!nombre) faltantes.push("nombre");
      if (!apellido_paterno) faltantes.push("apellido_paterno");
      if (!apellido_materno) faltantes.push("apellido_materno");
      if (!correo) faltantes.push("correo");

      if (faltantes.length > 0) {
        return {
          exito: false,
          errores: ["Faltan campos requeridos: " + faltantes.join(", ")],
          mensaje: "Error de validación",
        };
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(correo)) {
        return {
          exito: false,
          errores: ["El correo electrónico no es válido"],
          mensaje: "Error de validación",
        };
      }

      const { data: existeCi } = await obtenerClientePrivado()
        .from("usuario")
        .select("ci")
        .eq("ci", ci)
        .single();

      if (existeCi) {
        return {
          exito: false,
          errores: ["Ya existe un usuario con ese ci"],
          mensaje: "Error de validación",
        };
      }

      const { data: existeCorreo } = await obtenerClientePrivado()
        .from("usuario")
        .select("correo")
        .eq("correo", correo)
        .single();

      if (existeCorreo) {
        return {
          exito: false,
          errores: ["Ya existe un usuario con ese correo electrónico"],
          mensaje: "Error de validación",
        };
      }

      const baseLoginId = LoginId.generarBase({
        nombre,
        apellido_paterno,
        apellido_materno,
        sufijo: LoginId.sufijoDeRol("administrador"),
      });
      const loginId = await LoginId.generarUnico(baseLoginId, existeLoginId);
      const contraseniaInicial = PasswordUtils.generar();

      let passwordHasheada;
      try {
        passwordHasheada = await EncryptUtils.hashPassword(contraseniaInicial);
      } catch (error) {
        console.error("Error al hashear contraseña:", error);
        return {
          exito: false,
          errores: ["Error al procesar la contraseña"],
          mensaje: "Error en el registro",
        };
      }

      const { data: rolAdministrador, error: errorRolAdministrador } = await obtenerClientePrivado()
        .from('rol').select('id_rol').eq('rol', 'administrador').single();
      if (errorRolAdministrador) throw errorRolAdministrador;
      const datosParaInsertar = {
        ci: String(ci),
        rol_id_rol: rolAdministrador.id_rol,
        nombre,
        apellido_paterno,
        apellido_materno,
        login_id: loginId,
        correo,
        telefono: telefono || null,
        contrasenia: passwordHasheada,
        fecha_nac: fecha_nac || null,
        direccion: direccion || null,
        carrera_usuario: null,
        estado: true,
      };

      await crearUsuarioAuditado(datosParaInsertar);
      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .select('ci,rol_id_rol,nombre,apellido_paterno,apellido_materno,login_id,correo,telefono,fecha_nac,direccion,carrera_usuario,estado')
        .eq('ci', String(ci));

      if (error) {
        console.error("Error al insertar en Supabase:", error);
        return {
          exito: false,
          errores: ["Error en la base de datos: " + error.message],
          mensaje: "Error al registrar administrador",
        };
      }

      const respuestaData = { ...data[0] };
      delete respuestaData.contrasenia;

      return {
        exito: true,
        data: {
          ...respuestaData,
          login_id: loginId,
          contrasenia_inicial: contraseniaInicial,
        },
        mensaje: "Administrador registrado exitosamente",
      };
    } catch (error) {
      console.error("Error inesperado en registrarAdministrador:", error);
      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al procesar la solicitud",
      };
    }
  }

  async obtenerAdministradores() {
    try {
      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .select(SELECT_LISTADO)
        .eq("rol_id_rol", await idRolAdministrador())
        .eq("estado", true);

      if (error) {
        console.error("Error al obtener administradores:", error);
        return {
          exito: false,
          errores: ["Error al consultar la base de datos"],
          mensaje: "Error al obtener administradores",
        };
      }

      if (!data || data.length === 0) {
        return {
          exito: true,
          data: [],
          mensaje: "No hay administradores registrados",
        };
      }

      return {
        exito: true,
        data: data,
        mensaje: "Administradores obtenidos exitosamente",
        total: data.length,
      };
    } catch (error) {
      console.error("Error inesperado en obtenerAdministradores:", error);
      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al procesar la solicitud",
      };
    }
  }

  async actualizarAdministrador(ci, datosActualizar) {
    try {
      if (!ci || typeof ci !== "string" || ci.trim() === "") {
        return {
          exito: false,
          errores: ["La cédula es requerida"],
          mensaje: "Error de validación",
        };
      }

      const { data: adminExistente, error: errorExistente } = await obtenerClientePrivado()
        .from("usuario")
        .select("ci, rol_id_rol, correo")
        .eq("ci", ci)
        .eq("rol_id_rol", await idRolAdministrador())
        .single();

      if (errorExistente || !adminExistente) {
        return {
          exito: false,
          errores: ["No se encontró un administrador con esa cédula"],
          mensaje: "Administrador no encontrado",
        };
      }

      const camposPermitidos = ["correo", "telefono", "direccion"];

      const datosFiltrados = {};
      const camposRecibidos = Object.keys(datosActualizar);

      const camposInvalidos = camposRecibidos.filter(
        (campo) => !camposPermitidos.includes(campo),
      );

      if (camposInvalidos.length > 0) {
        return {
          exito: false,
          errores: [
            "Campo no editable: " +
              camposInvalidos.join(", ") +
              ". Permitidos: " +
              camposPermitidos.join(", "),
          ],
          mensaje: "Error de validación",
        };
      }

      camposRecibidos.forEach((campo) => {
        datosFiltrados[campo] = datosActualizar[campo];
      });

      if (Object.keys(datosFiltrados).length === 0) {
        return {
          exito: false,
          errores: [
            "No se enviaron campos válidos para actualizar. Los campos permitidos son: correo, teléfono, dirección",
          ],
          mensaje: "Error de validación",
        };
      }

      const erroresValidacion = [];

      if (datosFiltrados.hasOwnProperty("correo")) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(datosFiltrados.correo)) {
          erroresValidacion.push("El correo electrónico no es válido");
        } else {
          const { data: correoTomado } = await obtenerClientePrivado()
            .from("usuario")
            .select("ci")
            .eq("correo", datosFiltrados.correo)
            .maybeSingle();

          if (correoTomado && String(correoTomado.ci) !== String(ci)) {
            erroresValidacion.push(
              "Ya existe un usuario con ese correo electrónico",
            );
          }
        }
      }

      if (datosFiltrados.hasOwnProperty("telefono")) {
        if (
          datosFiltrados.telefono &&
          typeof datosFiltrados.telefono !== "string"
        ) {
          erroresValidacion.push("El teléfono debe ser texto");
        }

        if (datosFiltrados.telefono === "") {
          datosFiltrados.telefono = null;
        }
      }

      if (datosFiltrados.hasOwnProperty("direccion")) {
        if (
          datosFiltrados.direccion &&
          typeof datosFiltrados.direccion !== "string"
        ) {
          erroresValidacion.push("La dirección debe ser texto");
        }

        if (datosFiltrados.direccion === "") {
          datosFiltrados.direccion = null;
        }
      }

      if (erroresValidacion.length > 0) {
        return {
          exito: false,
          errores: erroresValidacion,
          mensaje: "Error de validación",
        };
      }

      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .update(datosFiltrados)
        .eq("ci", ci)
        .eq("rol_id_rol", adminExistente.rol_id_rol)
        .select(SELECT_DETALLE);

      if (error) {
        console.error("Error al actualizar en Supabase:", error);
        return {
          exito: false,
          errores: ["Error en la base de datos: " + error.message],
          mensaje: "Error al actualizar administrador",
        };
      }

      const respuestaData = { ...data[0] };
      delete respuestaData.contrasenia;

      if (correoCambio(adminExistente.correo, datosFiltrados.correo)) {
        await procesarCambioCorreo({ ci, correoAnterior: adminExistente.correo });
      }

      return {
        exito: true,
        data: respuestaData,
        mensaje: "Administrador actualizado exitosamente",
        camposActualizados: Object.keys(datosFiltrados),
      };
    } catch (error) {
      console.error("Error inesperado en actualizarAdministrador:", error);
      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al procesar la solicitud",
      };
    }
  }

  async eliminarAdministrador(ci) {
    try {
      if (!ci || typeof ci !== "string" || ci.trim() === "") {
        return {
          exito: false,
          errores: ["La cédula es requerida"],
          mensaje: "Error de validación",
        };
      }

      const { data: adminExistente, error: errorExistente } = await obtenerClientePrivado()
        .from("usuario")
        .select("ci, nombre, estado, rol_id_rol")
        .eq("ci", ci)
        .eq("rol_id_rol", await idRolAdministrador())
        .single();

      if (errorExistente || !adminExistente) {
        return {
          exito: false,
          errores: ["No se encontró un administrador con esa cédula"],
          mensaje: "Administrador no encontrado",
        };
      }

      if (adminExistente.estado === false) {
        return {
          exito: false,
          errores: ["El administrador ya se encuentra inactivo"],
          mensaje: "Operación no permitida",
        };
      }

      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .update({ estado: false })
        .eq("ci", ci)
        .eq("rol_id_rol", adminExistente.rol_id_rol)
        .select(SELECT_DETALLE);

      if (error) {
        console.error("Error al eliminar administrador:", error);
        return {
          exito: false,
          errores: ["Error en la base de datos: " + error.message],
          mensaje: "Error al eliminar administrador",
        };
      }

      await invalidarSesiones(ci);

      return {
        exito: true,
        data: data[0],
        mensaje: `Administrador ${adminExistente.nombre} ha sido desactivado exitosamente`,
        detalles: {
          ci: ci,
          estado_anterior: true,
          estado_nuevo: false,
        },
      };
    } catch (error) {
      console.error("Error inesperado en eliminarAdministrador:", error);
      return {
        exito: false,
        errores: ["Error interno del servidor"],
        mensaje: "Error al procesar la solicitud",
      };
    }
  }
}

module.exports = new AdministradorService();
