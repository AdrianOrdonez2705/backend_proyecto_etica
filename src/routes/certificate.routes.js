const { Router } = require("express");
const controller = require("../controllers/certificate.controller");
const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const router = Router();

router.post(
  "/enviar-lote",
  verificarAutenticacion,
  verificarPermisoCodigo("certificados.enviar_lote"),
  controller.generarCertificados,
);

module.exports = router;
