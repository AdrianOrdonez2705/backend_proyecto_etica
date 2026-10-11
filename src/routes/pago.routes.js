const { Router } = require("express");
const controller = require("../controllers/pago.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const router = Router();

router.get(
  "/inscripciones/:id_inscripcion/resumen",
  verificarAutenticacion,
  verificarPermisoCodigo("pagos.ver_resumen"),
  controller.resumenPago,
);

router.post(
  "/inscripciones/:id_inscripcion/pagar",
  verificarAutenticacion,
  verificarPermisoCodigo("pagos.pagar"),
  controller.pagarInscripcion,
);

router.get(
  "/facturas/:id_factura",
  verificarAutenticacion,
  verificarPermisoCodigo("pagos.ver_factura"),
  controller.obtenerFactura,
);

module.exports = router;
