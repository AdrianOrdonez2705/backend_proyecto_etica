const asistenciaService = require("../services/asistencia.service");
const { esMateriaDeDocente } = require("../utils/propiedad");

async function registrarAsistenciaClase(req, res, next) {
  try {
    const { materiaId } = req.params;
    const { fecha, asistencias } = req.body;

    if (!fecha) {
      return res.status(400).json({
        success: false,
        message: "Faltan campos requeridos",
        data: ["La fecha es obligatoria"],
      });
    }

    if (!Array.isArray(asistencias) || asistencias.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Faltan campos requeridos",
        data: ["Debe enviar la lista de asistencias"],
      });
    }

    const esDueno = await esMateriaDeDocente(materiaId, req.usuario.ci);
    if (!esDueno) {
      return res.status(403).json({
        success: false,
        message: "Acceso prohibido",
        data: ["La materia no pertenece al docente autenticado"],
      });
    }

    const result = await asistenciaService.registrarAsistenciaClase(
      materiaId,
      fecha,
      asistencias,
    );

    res.status(201).json({
      success: true,
      message: "Registro creado exitosamente",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function obtenerHistorialMateria(req, res, next) {
  try {
    const { materiaId } = req.params;

    const esDueno = await esMateriaDeDocente(materiaId, req.usuario.ci);
    if (!esDueno) {
      return res.status(403).json({
        success: false,
        message: "Acceso prohibido",
        data: ["La materia no pertenece al docente autenticado"],
      });
    }

    const result = await asistenciaService.obtenerHistorialMateria(materiaId);

    res.status(200).json({
      success: true,
      message: "Datos obtenidos correctamente",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function misAsistenciasPorMateria(req, res, next) {
  try {
    const { materiaId } = req.params;
    const estudianteId = req.usuario.ci;

    const result = await asistenciaService.misAsistenciasPorMateria(
      estudianteId,
      materiaId,
    );

    res.status(200).json({
      success: true,
      message: "Datos obtenidos correctamente",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  registrarAsistenciaClase,
  obtenerHistorialMateria,
  misAsistenciasPorMateria,
};
