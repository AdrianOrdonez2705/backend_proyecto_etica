const { Router } = require("express");
const controller = require("../controllers/cursoExtracurricular.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = Router();

router.post(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("extras.crear"),
  controller.crear,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("extras.ver"),
  controller.listar,
);

router.get(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("extras.ver"),
  controller.obtenerPorId,
);

router.put(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("extras.editar"),
  controller.actualizar,
);

router.delete(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("extras.eliminar"),
  controller.eliminar,
);

module.exports = router;
