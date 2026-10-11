const docenteService = require("../services/docente.service");
const { esMateriaDeDocente } = require("../utils/propiedad");

class DocenteController {
  async registrarDocente(req, res) {
    try {
      const camposRequeridos = [
        "ci",
        "nombre",
        "apellido_paterno",
        "apellido_materno",
        "correo",
        "telefono",
        "fecha_nac",
        "direccion",
        "experiencia",
      ];

      const camposFaltantes = camposRequeridos.filter(
        (campo) => !req.body[campo],
      );

      if (camposFaltantes.length > 0) {
        return res.status(400).json({
          exito: false,
          mensaje: "Faltan campos requeridos",
          errores: camposFaltantes,
        });
      }

      const { ci, correo, fecha_nac } = req.body;

      if (ci.length < 4) {
        return res.status(400).json({
          exito: false,
          mensaje: "El carnet de identidad debe tener al menos 4 caracteres",
          errores: ["CI inválido"],
        });
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(correo)) {
        return res.status(400).json({
          exito: false,
          mensaje: "El formato del correo electrónico no es válido",
          errores: ["Correo inválido"],
        });
      }

      const fecha = new Date(fecha_nac);
      if (isNaN(fecha.getTime())) {
        return res.status(400).json({
          exito: false,
          mensaje: "La fecha de nacimiento no es válida",
          errores: ["Fecha inválida"],
        });
      }

      if (fecha > new Date()) {
        return res.status(400).json({
          exito: false,
          mensaje: "La fecha de nacimiento no puede ser futura",
          errores: ["Fecha futura"],
        });
      }

      const resultado = await docenteService.registrarDocente(req.body);

      res.status(201).json(resultado);
    } catch (error) {
      console.error("Error en registrarDocente controller:", error);

      if (error.message.includes("Ya existe un usuario")) {
        return res.status(409).json({
          exito: false,
          mensaje: error.message,
          errores: ["Conflicto de datos"],
        });
      }

      res.status(500).json({
        exito: false,
        mensaje: "Error interno del servidor",
        errores: [error.message],
      });
    }
  }

  async verificarCI(req, res) {
    try {
      const { ci } = req.params;

      if (!ci) {
        return res.status(400).json({
          exito: false,
          mensaje: "Se requiere el carnet de identidad",
          errores: ["CI no proporcionado"],
        });
      }

      const existe = await docenteService.verificarCIExiste(ci);

      res.json({
        exito: true,
        mensaje: "Consulta exitosa",
        data: { existe },
      });
    } catch (error) {
      console.error("Error en verificarCI:", error);
      res.status(500).json({
        exito: false,
        mensaje: "Error al verificar el carnet",
        errores: [error.message],
      });
    }
  }

  async obtenerDocentes(req, res) {
    try {
      const docentes = await docenteService.obtenerDocentes();

      res.json({
        exito: true,
        mensaje: "Docentes obtenidos exitosamente",
        data: docentes,
        total: docentes.length,
      });
    } catch (error) {
      console.error("Error en obtenerDocentes:", error);
      res.status(500).json({
        exito: false,
        mensaje: "Error al obtener los docentes",
        errores: [error.message],
      });
    }
  }

  async obtenerDocente(req, res) {
    try {
      const { ci } = req.params;

      if (!ci) {
        return res.status(400).json({
          exito: false,
          mensaje: "Se requiere el carnet de identidad",
          errores: ["CI no proporcionado"],
        });
      }

      const docente = await docenteService.obtenerDocentePorCI(ci);

      res.json({
        exito: true,
        mensaje: "Docente obtenido exitosamente",
        data: docente,
      });
    } catch (error) {
      console.error("Error en obtenerDocente:", error);

      if (error.message.includes("No se encontró")) {
        return res.status(404).json({
          exito: false,
          mensaje: error.message,
          errores: ["Docente no encontrado"],
        });
      }

      res.status(500).json({
        exito: false,
        mensaje: "Error al obtener el docente",
        errores: [error.message],
      });
    }
  }

  async editarDocente(req, res) {
    try {
      const { ci } = req.params;
      const datosActualizar = req.body;

      if (!ci) {
        return res.status(400).json({
          exito: false,
          mensaje: "Se requiere el carnet de identidad",
          errores: ["CI no proporcionado"],
        });
      }

      const camposPermitidos = ["telefono", "direccion", "correo"];
      const camposEnviados = Object.keys(datosActualizar);
      const camposInvalidos = camposEnviados.filter(
        (campo) => !camposPermitidos.includes(campo),
      );

      if (camposInvalidos.length > 0) {
        return res.status(400).json({
          exito: false,
          mensaje: "Campos no permitidos para edición",
          errores: [
            `Campos inválidos: ${camposInvalidos.join(", ")}. Permitidos: ${camposPermitidos.join(", ")}`,
          ],
        });
      }

      if (datosActualizar.correo) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(datosActualizar.correo)) {
          return res.status(400).json({
            exito: false,
            mensaje: "El formato del correo electrónico no es válido",
            errores: ["Correo inválido"],
          });
        }
      }

      if (datosActualizar.telefono && datosActualizar.telefono.length < 8) {
        return res.status(400).json({
          exito: false,
          mensaje: "El teléfono debe tener al menos 8 caracteres",
          errores: ["Teléfono inválido"],
        });
      }

      const resultado = await docenteService.editarDocente(ci, datosActualizar);

      res.json(resultado);
    } catch (error) {
      console.error("Error en editarDocente:", error);

      if (error.message.includes("No se encontró")) {
        return res.status(404).json({
          exito: false,
          mensaje: error.message,
          errores: ["Docente no encontrado"],
        });
      }

      if (error.message.includes("No se proporcionaron")) {
        return res.status(400).json({
          exito: false,
          mensaje: error.message,
          errores: ["Sin campos para actualizar"],
        });
      }

      res.status(500).json({
        exito: false,
        mensaje: "Error al editar el docente",
        errores: [error.message],
      });
    }
  }

  async eliminarDocente(req, res) {
    try {
      const { ci } = req.params;

      if (!ci) {
        return res.status(400).json({
          exito: false,
          mensaje: "Se requiere el carnet de identidad",
          errores: ["CI no proporcionado"],
        });
      }

      const resultado = await docenteService.eliminarDocente(ci);

      res.json(resultado);
    } catch (error) {
      console.error("Error en eliminarDocente:", error);

      if (error.message.includes("No se encontró")) {
        return res.status(404).json({
          exito: false,
          mensaje: error.message,
          errores: ["Docente no encontrado"],
        });
      }

      res.status(500).json({
        exito: false,
        mensaje: "Error al eliminar el docente",
        errores: [error.message],
      });
    }
  }

  async obtenerMateriasDocente(req, res) {
    try {
      const { ci } = req.params;

      if (!ci) {
        return res.status(400).json({
          exito: false,
          mensaje: "Se requiere el carnet de identidad del docente",
          errores: ["CI no proporcionado"],
        });
      }

      if (String(ci) !== String(req.usuario.ci)) {
        return res.status(403).json({
          exito: false,
          mensaje: "Acceso prohibido",
          errores: ["Solo puedes ver tus propias materias"],
        });
      }

      const materias = await docenteService.obtenerMateriasPorDocente(ci);

      res.json({
        exito: true,
        mensaje: "Materias obtenidas exitosamente",
        data: materias,
      });
    } catch (error) {
      console.error("Error en obtenerMateriasDocente controller:", error);
      res.status(500).json({
        exito: false,
        mensaje: "Error al obtener las materias del docente",
        errores: [error.message],
      });
    }
  }

  async obtenerNotasEstudiantes(req, res) {
    try {
      const { id_materia } = req.params;

      if (!id_materia) {
        return res.status(400).json({
          exito: false,
          mensaje: "El código de la materia es requerido",
        });
      }

      const esDueno = await esMateriaDeDocente(id_materia, req.usuario.ci);
      if (!esDueno) {
        return res.status(403).json({
          exito: false,
          mensaje: "Acceso prohibido",
          errores: ["La materia no pertenece al docente autenticado"],
        });
      }

      const estudiantes =
        await docenteService.obtenerEstudiantesYNotas(id_materia);

      res.json({
        exito: true,
        mensaje: "Notas obtenidas correctamente",
        data: estudiantes,
      });
    } catch (error) {
      console.error("Error en obtenerNotasEstudiantes controller:", error);
      res.status(500).json({
        exito: false,
        mensaje: "Error al procesar la lista de notas",
        errores: [error.message],
      });
    }
  }

  async registrarNotas(req, res) {
    try {
      const { id_materia, notas } = req.body;

      if (!id_materia || !notas || !Array.isArray(notas)) {
        return res.status(400).json({
          exito: false,
          mensaje:
            "Cuerpo de solicitud inválido. Se requiere id_materia y el arreglo de notas.",
        });
      }

      const esDueno = await esMateriaDeDocente(id_materia, req.usuario.ci);
      if (!esDueno) {
        return res.status(403).json({
          exito: false,
          mensaje: "La materia no pertenece al docente autenticado",
          errores: ["La materia no pertenece al docente autenticado"],
        });
      }

      const resultado = await docenteService.agregarNotasEstudiantes(
        id_materia,
        notas,
      );

      res.status(201).json(resultado);
    } catch (error) {
      console.error("Error en registrarNotas controller:", error);

      if (error.message.includes("no están inscritos")) {
        return res.status(400).json({
          exito: false,
          mensaje: "Fallo en la validación de inscripciones",
          errores: [error.message],
        });
      }

      res.status(500).json({
        exito: false,
        mensaje: "Error interno al registrar notas",
        errores: [error.message],
      });
    }
  }
  async editarNotas(req, res) {
    try {
      const { id_materia, notas } = req.body;

      if (!id_materia || !notas || !Array.isArray(notas)) {
        return res.status(400).json({
          exito: false,
          mensaje:
            "Cuerpo de solicitud inválido. Se requiere id_materia y el arreglo de notas.",
          errores: ["Payload inválido"],
        });
      }

      const resultado = await docenteService.editarNotasEstudiantes(
        id_materia,
        notas,
        req.usuario?.ci,
      );

      res.json(resultado);
    } catch (error) {
      console.error("Error en editarNotas controller:", error);

      if (error.message.includes("no pertenece al docente autenticado")) {
        return res.status(403).json({
          exito: false,
          mensaje: error.message,
          errores: [error.message],
        });
      }

      if (
        error.message.includes("no están inscritos") ||
        error.message.includes("no existe") ||
        error.message.includes("inválida")
      ) {
        return res.status(400).json({
          exito: false,
          mensaje: "Fallo en la validación de edición de notas",
          errores: [error.message],
        });
      }

      res.status(500).json({
        exito: false,
        mensaje: "Error interno al editar notas",
        errores: [error.message],
      });
    }
  }

  async listarOpciones(req, res) {
    try {
      const opciones = await docenteService.listarOpcionesDocentes();

      res.json({
        exito: true,
        mensaje: "Docentes obtenidos exitosamente",
        data: opciones,
      });
    } catch (error) {
      console.error("Error en listarOpciones:", error);
      res.status(500).json({
        exito: false,
        mensaje: "Error al obtener los docentes",
        errores: [error.message],
      });
    }
  }
}

module.exports = new DocenteController();
