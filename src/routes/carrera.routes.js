const { Router } = require("express");
const carreraController = require("../controllers/carrera.controller");

const {
  verificarAutenticacion,
  verificarPermiso,
} = require("../middlewares/auth.middleware");

const router = Router();

router.get(
  "/disponibles",
  verificarAutenticacion,
  carreraController.obtenerCarreras,
);

router.get(
  "/disponibles/:codigo",
  verificarAutenticacion,
  carreraController.obtenerCarreraSinMaterias,
);

router.get(
  "/disponibles/:codigo/materias",
  verificarAutenticacion,
  carreraController.obtenerMateriasPorCarrera,
);

router.post(
  "/",
  verificarAutenticacion,
  verificarPermiso("crear carreras"),
  carreraController.crearCarrera,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermiso("crear carreras"),
  carreraController.obtenerCarreras,
);

router.put(
  "/:codigo",
  verificarAutenticacion,
  verificarPermiso("crear carreras"),
  carreraController.actualizarCarrera,
);

router.get(
  "/:codigo",
  verificarAutenticacion,
  verificarPermiso("crear carreras"),
  carreraController.obtenerCarreraPorCodigo,
);

module.exports = router;
