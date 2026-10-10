const supabase = require("../config/supabase");

const Administrador = require("../models/Administrador");

const EncryptUtils = require("../utils/encrypt");

class AdministradorService {
  async registrarAdministrador(datosAdministrador) {
    try {
      const nuevoAdmin = new Administrador(datosAdministrador);

      const validacion = nuevoAdmin.validar();
      if (!validacion.valido) {
        return {
          exito: false,
          errores: validacion.errores,
          mensaje: "Error de validación",
        };
      }

      const { data: existeCi, error: errorCi } = await supabase
        .from("usuario")
        .select("ci")
        .eq("ci", nuevoAdmin.ci)
        .single();

      if (existeCi) {
        return {
          exito: false,
          errores: ["Ya existe un usuario con ese ci"],
          mensaje: "Error de validación",
        };
      }

      const { data: existeCorreo, error: errorCorreo } = await supabase
        .from("usuario")
        .select("correo")
        .eq("correo", nuevoAdmin.correo)
        .single();

      if (existeCorreo) {
        return {
          exito: false,
          errores: ["Ya existe un usuario con ese correo electrónico"],
          mensaje: "Error de validación",
        };
      }

      try {
        const passwordHasheada = await EncryptUtils.hashPassword(
          nuevoAdmin.contrasenia,
        );
        nuevoAdmin.contrasenia = passwordHasheada;
      } catch (error) {
        console.error("Error al hashear contraseña:", error);
        return {
          exito: false,
          errores: ["Error al procesar la contraseña"],
          mensaje: "Error en el registro",
        };
      }

      const datosParaInsertar = nuevoAdmin.toDatabase();

      const { data, error } = await supabase
        .from("usuario")
        .insert([datosParaInsertar])
        .select();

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
        data: data[0],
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
      const { data, error } = await supabase
        .from("usuario")
        .select(
          `
                    ci,
                    rol_id_rol,
                    nombre,
                    telefono,
                    fecha_nac,
                    direccion,
                    correo,
                    estado
                `,
        )
        .eq("rol_id_rol", 1)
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

      const { data: adminExistente, error: errorExistente } = await supabase
        .from("usuario")
        .select("ci, rol_id_rol")
        .eq("ci", ci)
        .eq("rol_id_rol", 1)
        .single();

      if (errorExistente || !adminExistente) {
        return {
          exito: false,
          errores: ["No se encontró un administrador con esa cédula"],
          mensaje: "Administrador no encontrado",
        };
      }

      const camposPermitidos = ["contrasenia", "telefono", "direccion"];

      const datosFiltrados = {};
      const camposRecibidos = Object.keys(datosActualizar);

      camposRecibidos.forEach((campo) => {
        if (camposPermitidos.includes(campo)) {
          datosFiltrados[campo] = datosActualizar[campo];
        }
      });

      if (Object.keys(datosFiltrados).length === 0) {
        return {
          exito: false,
          errores: [
            "No se enviaron campos válidos para actualizar. Los campos permitidos son: contraseña, teléfono, dirección",
          ],
          mensaje: "Error de validación",
        };
      }

      const erroresValidacion = [];

      if (datosFiltrados.hasOwnProperty("contrasenia")) {
        const validacionPassword = EncryptUtils.validarFortalezaPassword(
          datosFiltrados.contrasenia,
        );
        if (!validacionPassword.valida) {
          erroresValidacion.push(...validacionPassword.errores);
        } else {
          try {
            const passwordHasheada = await EncryptUtils.hashPassword(
              datosFiltrados.contrasenia,
            );
            datosFiltrados.contrasenia = passwordHasheada;
          } catch (error) {
            erroresValidacion.push("Error al procesar la nueva contraseña");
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

      const { data, error } = await supabase
        .from("usuario")
        .update(datosFiltrados)
        .eq("ci", ci)
        .eq("rol_id_rol", 1)
        .select();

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

      return {
        exito: true,
        data: data[0],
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

      const { data: adminExistente, error: errorExistente } = await supabase
        .from("usuario")
        .select("ci, nombre, estado")
        .eq("ci", ci)
        .eq("rol_id_rol", 1)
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

      const { data, error } = await supabase
        .from("usuario")
        .update({ estado: false })
        .eq("ci", ci)
        .eq("rol_id_rol", 1)
        .select();

      if (error) {
        console.error("Error al eliminar administrador:", error);
        return {
          exito: false,
          errores: ["Error en la base de datos: " + error.message],
          mensaje: "Error al eliminar administrador",
        };
      }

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
