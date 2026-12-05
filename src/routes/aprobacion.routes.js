const { Router } = require("express");
const controller = require("../controllers/aprobacion.controller");
const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");
const { validarParametros } = require("../middlewares/validarParametros.middleware");

const router = Router();

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("aprobaciones.ver"),
  controller.listar,
);

router.post(
  "/:id/aprobar",
  verificarAutenticacion,
  validarParametros({ id: "uuid" }),
  verificarPermisoCodigo("aprobaciones.resolver"),
  controller.aprobar,
);

router.post(
  "/:id/rechazar",
  verificarAutenticacion,
  validarParametros({ id: "uuid" }),
  verificarPermisoCodigo("aprobaciones.resolver"),
  controller.rechazar,
);

module.exports = router;
