const { Router } = require("express");
const carreraController = require("../controllers/carrera.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const router = Router();

router.get(
  "/disponibles",
  verificarAutenticacion,
  verificarPermisoCodigo("oferta.ver"),
  carreraController.obtenerCarreras,
);

router.get(
  "/disponibles/:codigo",
  verificarAutenticacion,
  verificarPermisoCodigo("oferta.ver"),
  carreraController.obtenerCarreraSinMaterias,
);

router.get(
  "/disponibles/:codigo/materias",
  verificarAutenticacion,
  verificarPermisoCodigo("oferta.ver"),
  carreraController.obtenerMateriasPorCarrera,
);

router.post(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("carreras.crear"),
  carreraController.crearCarrera,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("carreras.ver"),
  carreraController.obtenerCarreras,
);

router.put(
  "/:codigo",
  verificarAutenticacion,
  verificarPermisoCodigo("carreras.editar"),
  carreraController.actualizarCarrera,
);

router.get(
  "/:codigo",
  verificarAutenticacion,
  verificarPermisoCodigo("carreras.ver"),
  carreraController.obtenerCarreraPorCodigo,
);

module.exports = router;
