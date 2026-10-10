const { Router } = require("express");
const controller = require("../controllers/cursoExtracurricular.controller");

const {
  verificarAutenticacion,
  verificarRol,
  verificarPermiso,
} = require("../middlewares/auth.middleware");

const router = Router();

router.post(
  "/",
  verificarAutenticacion,
  verificarRol([1]),
  verificarPermiso("crear materias"),
  controller.crear,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarRol([1]),
  verificarPermiso("ver cursos"),
  controller.listar,
);

router.get(
  "/:id",
  verificarAutenticacion,
  verificarRol([1]),
  verificarPermiso("ver cursos"),
  controller.obtenerPorId,
);

router.put(
  "/:id",
  verificarAutenticacion,
  verificarRol([1]),
  verificarPermiso("crear materias"),
  controller.actualizar,
);

router.delete(
  "/:id",
  verificarAutenticacion,
  verificarRol([1]),
  verificarPermiso("crear materias"),
  controller.eliminar,
);

module.exports = router;
