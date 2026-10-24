const { Router } = require("express");
const controller = require("../controllers/configuracionSeguridad.controller");
const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const router = Router();

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("seguridad.configurar"),
  controller.obtener,
);

router.put(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("seguridad.configurar"),
  controller.actualizar,
);

module.exports = router;
