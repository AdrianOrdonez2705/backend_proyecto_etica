const { Router } = require("express");
const aulaController = require("../controllers/aula.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = Router();

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("aulas.ver"),
  aulaController.listar,
);

router.get(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("aulas.ver"),
  aulaController.obtenerPorId,
);

router.post(
  "/nuevaAula",
  verificarAutenticacion,
  verificarPermisoCodigo("aulas.crear"),
  aulaController.insertarAulaNueva,
);

module.exports = router;
