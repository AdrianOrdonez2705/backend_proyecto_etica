const supabase = require("../config/supabase");
const { errorOperacion } = require('../utils/erroresSeguros');
const { obtenerClientePrivado } = require("../config/supabasePrivado");
const { invalidarSesiones } = require("./sesion.service");
const { procesarCambioCorreo, correoCambio } = require("./cambioCorreo.service");

// Privacidad por defecto: el listado no expone teléfono, dirección ni fecha de nacimiento.
const SELECT_LISTADO =
  "ci, login_id, nombre, apellido_paterno, apellido_materno, correo, estado, rol_id_rol, rol!inner(rol)";
const EncryptUtils = require("../utils/encrypt");
const LoginId = require("../utils/loginId");
const PasswordUtils = require("../utils/password");
const { crearUsuarioAuditado } = require('./auditoriaPrivilegios.service');

async function existeLoginId(loginId) {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci")
    .eq("login_id", loginId)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

class DocenteService {
  async registrarDocente(datosDocente) {
    try {
      const { data: usuarioExiste, error: errorBusqueda } = await obtenerClientePrivado()
        .from("usuario")
        .select("ci")
        .eq("ci", datosDocente.ci)
        .single();

      if (usuarioExiste) {
        throw new Error("Ya existe un usuario con ese carnet de identidad");
      }

      const { data: correoExiste, error: errorCorreo } = await obtenerClientePrivado()
        .from("usuario")
        .select("correo")
        .eq("correo", datosDocente.correo)
        .single();

      if (correoExiste) {
        throw new Error("Ya existe un usuario con ese correo electrónico");
      }

      const { data: rolDocente, error: errorRol } = await obtenerClientePrivado()
        .from("rol")
        .select("id_rol")
        .eq("rol", "docente")
        .single();

      if (errorRol || !rolDocente) {
        throw new Error("No se encontró el rol de docente en el sistema");
      }

      const baseLoginId = LoginId.generarBase({
        nombre: datosDocente.nombre,
        apellido_paterno: datosDocente.apellido_paterno,
        apellido_materno: datosDocente.apellido_materno,
        sufijo: LoginId.sufijoDeRol("docente"),
      });
      const loginId = await LoginId.generarUnico(baseLoginId, existeLoginId);
      const contraseniaInicial = PasswordUtils.generar();
      const contraseniaHasheada = await EncryptUtils.hashPassword(
        contraseniaInicial,
      );

      const nuevoUsuario = {
        ci: datosDocente.ci,
        nombre: datosDocente.nombre,
        apellido_paterno: datosDocente.apellido_paterno,
        apellido_materno: datosDocente.apellido_materno,
        login_id: loginId,
        correo: datosDocente.correo,
        telefono: datosDocente.telefono,
        contrasenia: contraseniaHasheada,
        fecha_nac: datosDocente.fecha_nac,
        direccion: datosDocente.direccion,
        experiencia: datosDocente.experiencia,
        rol_id_rol: rolDocente.id_rol,
        carrera_usuario: null,
        estado: true,
      };

      await crearUsuarioAuditado(nuevoUsuario);
      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .select('ci,nombre,correo')
        .eq('ci', String(nuevoUsuario.ci));

      if (error) {
        console.error("Error al insertar usuario:", error);
        throw new Error("Error al registrar el docente: " + error.message);
      }

      return {
        exito: true,
        mensaje: "Docente registrado exitosamente",
        data: {
          ci: data[0].ci,
          nombre: data[0].nombre,
          correo: data[0].correo,
          login_id: loginId,
          contrasenia_inicial: contraseniaInicial,
        },
      };
    } catch (error) {
      console.error("Error en registrarDocente:", error);
      throw error;
    }
  }

  async verificarCIExiste(ci) {
    try {
      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .select("ci")
        .eq("ci", ci)
        .single();

      return !!data;
    } catch (error) {
      return false;
    }
  }

  async listarOpcionesDocentes() {
    try {
      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .select(
          `
          ci,
          nombre,
          apellido_paterno,
          apellido_materno,
          rol!inner(rol)
        `,
        )
        .eq("rol.rol", "docente")
        .eq("estado", true)
        .order("nombre", { ascending: true });

      if (error) {
        throw new Error("Error al obtener los docentes: " + error.message);
      }

      return (data || []).map((docente) => ({
        ci: docente.ci,
        nombre: docente.nombre,
        apellido_paterno: docente.apellido_paterno,
        apellido_materno: docente.apellido_materno,
        nombre_completo: [docente.nombre, docente.apellido_paterno, docente.apellido_materno]
          .filter(Boolean)
          .join(" "),
      }));
    } catch (error) {
      console.error("Error en listarOpcionesDocentes:", error);
      throw error;
    }
  }

  async obtenerDocentes() {
    try {
      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .select(SELECT_LISTADO)
        .eq("rol.rol", "docente")
        .eq("estado", true)
        .order("nombre", { ascending: true });

      if (error) {
        throw new Error("Error al obtener los docentes: " + error.message);
      }

      return data;
    } catch (error) {
      console.error("Error en obtenerDocentes:", error);
      throw error;
    }
  }

  async editarDocente(ci, datosActualizar) {
    try {
      const { data: docente, error: errorDocente } = await obtenerClientePrivado()
        .from("usuario")
        .select("ci, correo, rol!inner(rol)")
        .eq("ci", ci)
        .eq("rol.rol", "docente")
        .eq("estado", true)
        .single();

      if (errorDocente || !docente) {
        throw new Error("No se encontró el docente o está inactivo");
      }

      const datosPermitidos = {};
      if (datosActualizar.telefono !== undefined) {
        datosPermitidos.telefono = datosActualizar.telefono;
      }
      if (datosActualizar.direccion !== undefined) {
        datosPermitidos.direccion = datosActualizar.direccion;
      }
      if (datosActualizar.correo !== undefined) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(datosActualizar.correo)) {
          throw new Error("El formato del correo electrónico no es válido");
        }
        datosPermitidos.correo = datosActualizar.correo;
      }

      if (Object.keys(datosPermitidos).length === 0) {
        throw new Error("No se proporcionaron campos válidos para actualizar");
      }

      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .update(datosPermitidos)
        .eq("ci", ci)
        .select("ci, nombre");

      if (error) {
        console.error("Error al actualizar docente:", error);
        throw new Error("Error al actualizar el docente: " + error.message);
      }

      if (correoCambio(docente.correo, datosPermitidos.correo)) {
        await procesarCambioCorreo({ ci, correoAnterior: docente.correo });
      }

      return {
        exito: true,
        mensaje: "Docente actualizado exitosamente",
        data: {
          ci: data[0].ci,
          nombre: data[0].nombre,
          camposActualizados: Object.keys(datosPermitidos),
        },
      };
    } catch (error) {
      console.error("Error en editarDocente:", error);
      throw error;
    }
  }

  async eliminarDocente(ci) {
    try {
      const { data: docente, error: errorDocente } = await obtenerClientePrivado()
        .from("usuario")
        .select("ci, nombre, rol!inner(rol)")
        .eq("ci", ci)
        .eq("rol.rol", "docente")
        .eq("estado", true)
        .single();

      if (errorDocente || !docente) {
        throw new Error("No se encontró el docente o ya está inactivo");
      }

      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .update({ estado: false })
        .eq("ci", ci)
        .select("ci");

      if (error) {
        console.error("Error al eliminar docente:", error);
        throw new Error("Error al eliminar el docente: " + error.message);
      }

      await invalidarSesiones(ci);

      return {
        exito: true,
        mensaje: "Docente eliminado exitosamente",
        data: {
          ci: docente.ci,
          nombre: docente.nombre,
        },
      };
    } catch (error) {
      console.error("Error en eliminarDocente:", error);
      throw error;
    }
  }

  async obtenerDocentePorCI(ci) {
    try {
      const { data, error } = await obtenerClientePrivado()
        .from("usuario")
        .select(
          `
          ci,
          nombre,
          apellido_paterno,
          apellido_materno,
          login_id,
          correo,
          telefono,
          direccion,
          experiencia,
          fecha_nac,
          estado,
          rol!inner(rol)
        `,
        )
        .eq("ci", ci)
        .eq("rol.rol", "docente")
        .eq("estado", true)
        .single();

      if (error || !data) {
        throw new Error("No se encontró el docente o está inactivo");
      }

      return data;
    } catch (error) {
      console.error("Error en obtenerDocentePorCI:", error);
      throw error;
    }
  }

  async obtenerMateriasPorDocente(ci) {
    try {
      const { data, error } = await obtenerClientePrivado()
        .from("materia")
        .select(
          `
          id_materia,
          nombre,
          tipo,
          cupo,
          dia,
          hora_inicio,
          hora_fin,
          fecha_inicio,
          fecha_fin,
          carrera_codigo,
          aula_id_aula,
          aula:aula_id_aula (
            id_aula,
            nombre
          ),
          inscritos:inscripciones_materia(count)
        `,
        )
        .eq("usuario_ci", ci);

      if (error) {
        throw new Error("Error al consultar las materias: " + error.message);
      }

      const materiasFormateadas = data.map((materia) => {
        const count =
          materia.inscritos && materia.inscritos[0]
            ? materia.inscritos[0].count
            : 0;

        const { inscritos, ...resto } = materia;

        return {
          ...resto,
          inscritos: count,
        };
      });

      return materiasFormateadas;
    } catch (error) {
      console.error("Error en obtenerMateriasPorDocente:", error);
      throw error;
    }
  }

  async obtenerEstudiantesYNotas(id_materia) {
    try {
      const { data, error } = await obtenerClientePrivado()
        .from("inscripciones_materia")
        .select(
          `
        materia_id_materia,
        inscripcion:inscripcion_id_inscripcion (
          usuario:usuario_ci (
            ci,
            nombre,
            apellido_paterno,
            apellido_materno,
            correo,
            notas!left (
              id_nota,
              calificacion,
              materia_id_materia
            )
          )
        )
      `,
        )
        .eq("materia_id_materia", id_materia)
        .eq("estado_academico", "EN_CURSO");

      if (error) throw error;

      const estudiantes = data.map((e) => {
        const usuario = e.inscripcion?.usuario;
        const nombreCompleto = [
          usuario?.nombre,
          usuario?.apellido_paterno,
          usuario?.apellido_materno,
        ]
          .filter(Boolean)
          .join(" ");

        return {
          id_estudiante: usuario?.ci,
          correo: usuario?.correo,
          nombre: nombreCompleto || usuario?.nombre || "Sin nombre",
          notas: (usuario?.notas || [])
            .filter((n) => n.materia_id_materia === id_materia)
            .map((n) => ({
              id_nota: n.id_nota,
              calificacion: n.calificacion,
            })),
        };
      });

      return estudiantes;
    } catch (error) {
      console.error("Error en obtenerEstudiantesYNotas:", error);
      throw error;
    }
  }

  async agregarNotasEstudiantes(id_materia, notasArray) {
    try {
      const cisEstudiantes = [
        ...new Set(notasArray.map((n) => n.id_estudiante)),
      ];

      const { data: inscripcionesValidas, error: errorValidacion } =
        await obtenerClientePrivado()
          .from("inscripciones_materia")
          .select(
            `
          materia_id_materia,
          inscripcion!inner (
            usuario_ci
          )
        `,
          )
          .eq("materia_id_materia", id_materia)
          .in("inscripcion.usuario_ci", cisEstudiantes);

      if (errorValidacion)
        throw new Error(
          "Error al validar inscripciones: " + errorValidacion.message,
        );

      const cisValidados = inscripcionesValidas.map(
        (i) => i.inscripcion.usuario_ci,
      );
      const estudiantesNoInscritos = cisEstudiantes.filter(
        (ci) => !cisValidados.includes(ci),
      );

      if (estudiantesNoInscritos.length > 0) {
        throw new Error(
          `Los siguientes estudiantes no están inscritos en esta materia: ${estudiantesNoInscritos.join(", ")}`,
        );
      }

      const filasAInsertar = notasArray.map((nota) => ({
        usuario_ci: nota.id_estudiante,
        materia_id_materia: id_materia,
        calificacion: nota.nueva_nota,
      }));

      const { data, error: errorInsert } = await obtenerClientePrivado()
        .from("notas")
        .insert(filasAInsertar)
        .select();

      if (errorInsert)
        throw new Error("Error al insertar las notas: " + errorInsert.message);

      return {
        exito: true,
        mensaje: `Se registraron ${data.length} notas exitosamente.`,
        data,
      };
    } catch (error) {
      console.error("Error en agregarNotasEstudiantes:", error);
      throw error;
    }
  }
  async editarNotasEstudiantes(id_materia, notasArray, docente_ci) {
    try {
      console.log("SERVICE editarNotasEstudiantes -> INICIO", {
        id_materia,
        docente_ci,
        notasArray,
      });

      const { data: materia, error: errorMateria } = await obtenerClientePrivado()
        .from("materia")
        .select("id_materia, usuario_ci, nombre")
        .eq("id_materia", id_materia)
        .single();

      console.log("SERVICE editarNotasEstudiantes -> materia encontrada", {
        materia,
        errorMateria,
      });

      if (errorMateria || !materia) {
        throw new Error("La materia no existe");
      }

      console.log("SERVICE editarNotasEstudiantes -> comparación docente", {
        docenteToken: docente_ci,
        docenteMateria: materia.usuario_ci,
      });

      if (docente_ci && String(materia.usuario_ci) !== String(docente_ci)) {
        // Segunda capa (la ruta ya verifica la propiedad).
        const errorPropiedad = new Error("La materia no pertenece al docente autenticado");
        errorPropiedad.status = 403;
        throw errorPropiedad;
      }

      const cisEstudiantes = [
        ...new Set(notasArray.map((n) => n.id_estudiante)),
      ];

      console.log("SERVICE editarNotasEstudiantes -> estudiantes recibidos", {
        cisEstudiantes,
      });

      const { data: inscripcionesValidas, error: errorValidacion } =
        await obtenerClientePrivado()
          .from("inscripciones_materia")
          .select(
            `
          materia_id_materia,
          estado_academico,
          inscripcion!inner (
            usuario_ci
          )
        `,
          )
          .eq("materia_id_materia", id_materia)
          .eq("estado_academico", "EN_CURSO")
          .in("inscripcion.usuario_ci", cisEstudiantes);

      console.log("SERVICE editarNotasEstudiantes -> inscripciones válidas", {
        inscripcionesValidas,
        errorValidacion,
      });

      if (errorValidacion) {
        throw new Error(
          "Error al validar inscripciones: " + errorValidacion.message,
        );
      }

      const cisValidados = inscripcionesValidas.map(
        (i) => i.inscripcion.usuario_ci,
      );

      const estudiantesNoInscritos = cisEstudiantes.filter(
        (ci) => !cisValidados.includes(ci),
      );

      console.log(
        "SERVICE editarNotasEstudiantes -> estudiantes no inscritos",
        {
          estudiantesNoInscritos,
        },
      );

      if (estudiantesNoInscritos.length > 0) {
        throw new Error(
          `Los siguientes estudiantes no están inscritos en esta materia o no están en curso: ${estudiantesNoInscritos.join(", ")}`,
        );
      }

      const notasActualizadas = [];
      const errores = [];

      for (const estudiante of notasArray) {
        const { id_estudiante, nombre, nuevas_notas } = estudiante;

        console.log("SERVICE editarNotasEstudiantes -> procesando estudiante", {
          id_estudiante,
          nombre,
          nuevas_notas,
        });

        if (!Array.isArray(nuevas_notas) || nuevas_notas.length === 0) {
          errores.push({
            id_estudiante,
            nombre,
            error: "No se enviaron notas para actualizar",
          });
          continue;
        }

        for (const nota of nuevas_notas) {
          const { id_nota, calificacion } = nota;

          console.log("SERVICE editarNotasEstudiantes -> procesando nota", {
            id_estudiante,
            id_nota,
            calificacion,
          });

          if (id_nota === undefined || calificacion === undefined) {
            errores.push({
              id_estudiante,
              nombre,
              id_nota,
              error: "Faltan campos requeridos en la nota",
            });
            continue;
          }

          const calificacionNumerica = Number(calificacion);

          if (
            Number.isNaN(calificacionNumerica) ||
            calificacionNumerica < 0 ||
            calificacionNumerica > 100
          ) {
            errores.push({
              id_estudiante,
              nombre,
              id_nota,
              error: "La calificación es inválida. Debe estar entre 0 y 100",
            });
            continue;
          }

          const { data: notaExistente, error: errorNotaExistente } =
            await obtenerClientePrivado()
              .from("notas")
              .select("id_nota, usuario_ci, materia_id_materia, calificacion")
              .eq("id_nota", id_nota)
              .single();

          console.log("SERVICE editarNotasEstudiantes -> nota existente", {
            notaExistente,
            errorNotaExistente,
          });

          if (errorNotaExistente || !notaExistente) {
            errores.push({
              id_estudiante,
              nombre,
              id_nota,
              error: "La nota no existe",
            });
            continue;
          }

          if (String(notaExistente.usuario_ci) !== String(id_estudiante)) {
            errores.push({
              id_estudiante,
              nombre,
              id_nota,
              error: "La nota no pertenece al estudiante indicado",
            });
            continue;
          }

          if (String(notaExistente.materia_id_materia) !== String(id_materia)) {
            errores.push({
              id_estudiante,
              nombre,
              id_nota,
              error: "La nota no pertenece a la materia indicada",
            });
            continue;
          }

          const { data: notaActualizada, error: errorUpdate } = await obtenerClientePrivado()
            .from("notas")
            .update({ calificacion: calificacionNumerica })
            .eq("id_nota", id_nota)
            .select("id_nota, usuario_ci, materia_id_materia, calificacion")
            .single();

          console.log("SERVICE editarNotasEstudiantes -> nota actualizada", {
            notaActualizada,
            errorUpdate,
          });

          if (errorUpdate) {
            errores.push({
              id_estudiante,
              nombre,
              id_nota,
              error: errorOperacion(errorUpdate, 'No se pudo actualizar la nota'),
            });
            continue;
          }

          notasActualizadas.push({
            id_estudiante,
            nombre,
            id_nota: notaActualizada.id_nota,
            calificacion: notaActualizada.calificacion,
          });
        }
      }

      const agrupadas = [];

      for (const item of notasArray) {
        const delEstudiante = notasActualizadas.filter(
          (n) => String(n.id_estudiante) === String(item.id_estudiante),
        );

        agrupadas.push({
          id_estudiante: item.id_estudiante,
          nombre: item.nombre,
          nuevas_notas: delEstudiante.map((n) => ({
            id_nota: n.id_nota,
            calificacion: n.calificacion,
          })),
        });
      }

      console.log("SERVICE editarNotasEstudiantes -> RESULTADO FINAL", {
        id_materia,
        agrupadas,
        errores,
      });

      return {
        exito: true,
        mensaje: `Se actualizaron ${notasActualizadas.length} notas exitosamente.`,
        data: {
          id_materia,
          notas: agrupadas,
        },
        errores,
      };
    } catch (error) {
      console.error("Error en editarNotasEstudiantes:", error);
      throw error;
    }
  }
}

module.exports = new DocenteService();
