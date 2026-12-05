const { Router } = require("express");
const controller = require("../controllers/curso.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = Router();

router.post(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("materias.crear"),
  controller.crearCurso,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("materias.ver"),
  controller.listarCursos,
);

router.get(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("materias.ver"),
  controller.obtenerCurso,
);

router.get(
  "/:id/estudiantes-pagos",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("materias.ver"),
  controller.obtenerEstudiantesPagosCurso,
);

router.get(
  "/:id/resumen-pagos",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("materias.ver"),
  controller.obtenerResumenPagosCurso,
);

router.put(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("materias.editar"),
  controller.actualizarCurso,
);

router.delete(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("materias.eliminar"),
  controller.eliminarCurso,
);

module.exports = router;
