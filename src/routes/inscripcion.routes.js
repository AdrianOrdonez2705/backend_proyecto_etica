const { Router } = require("express");
const controller = require("../controllers/inscripcion.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = Router();

router.get(
  "/materias",
  verificarAutenticacion,
  verificarPermisoCodigo("oferta.ver"),
  controller.listarMateriasDisponibles,
);

router.get(
  "/materias/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("oferta.ver"),
  controller.obtenerDetalleMateria,
);

router.get(
  "/extracurriculares",
  verificarAutenticacion,
  verificarPermisoCodigo("oferta.ver"),
  controller.listarExtracurriculares,
);

router.get(
  "/extracurriculares/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("oferta.ver"),
  controller.obtenerDetalleExtracurricular,
);

router.post(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("inscripcion.crear"),
  controller.crearInscripcion,
);

router.get(
  "/mis-inscripciones",
  verificarAutenticacion,
  verificarPermisoCodigo("inscripcion.ver_propias"),
  controller.misInscripciones,
);

router.get(
  "/activas",
  verificarAutenticacion,
  verificarPermisoCodigo("inscripcion.ver_propias"),
  controller.listarInscripcionesActivas,
);

router.patch(
  "/:inscripcionId/materias/:materiaId/retirar",
  verificarAutenticacion,
  validarParametros({ inscripcionId: "entero", materiaId: "entero" }),
  verificarPermisoCodigo("inscripcion.retirar"),
  controller.retirarMateria,
);

router.post(
  "/actualizar-estados",
  verificarAutenticacion,
  verificarPermisoCodigo("inscripcion.actualizar_estados"),
  controller.ejecutarActualizacionEstados,
);

router.get(
  "/en-curso",
  verificarAutenticacion,
  verificarPermisoCodigo("inscripcion.ver_propias"),
  controller.listarMateriasEnCurso,
);

router.get(
  "/culminadas",
  verificarAutenticacion,
  verificarPermisoCodigo("inscripcion.ver_propias"),
  controller.listarMateriasCulminadas,
);

router.get(
  "/retiradas",
  verificarAutenticacion,
  verificarPermisoCodigo("inscripcion.ver_propias"),
  controller.listarMateriasRetiradas,
);

router.get(
  "/estado-academico",
  verificarAutenticacion,
  verificarPermisoCodigo("inscripcion.ver_propias"),
  controller.listarEstadoAcademico,
);

module.exports = router;
