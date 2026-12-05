const { Router } = require("express");
const controller = require("../controllers/certificate.controller");
const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { verificarPropiedadMateria } = require("../middlewares/propiedad.middleware");
const router = Router();

router.post(
  "/enviar-lote",
  verificarAutenticacion,
  verificarPermisoCodigo("certificados.enviar_lote"),
  verificarPropiedadMateria("body", "id_materia"),
  controller.generarCertificados,
);

module.exports = router;
