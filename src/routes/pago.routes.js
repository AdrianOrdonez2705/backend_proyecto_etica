const { Router } = require("express");
const controller = require("../controllers/pago.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = Router();

router.get(
  "/inscripciones/:id_inscripcion/resumen",
  verificarAutenticacion,
  validarParametros({ id_inscripcion: "entero" }),
  verificarPermisoCodigo("pagos.ver_resumen"),
  controller.resumenPago,
);

router.post(
  "/inscripciones/:id_inscripcion/pagar",
  verificarAutenticacion,
  validarParametros({ id_inscripcion: "entero" }),
  verificarPermisoCodigo("pagos.pagar"),
  controller.pagarInscripcion,
);

router.get(
  "/facturas/:id_factura",
  verificarAutenticacion,
  validarParametros({ id_factura: "entero" }),
  verificarPermisoCodigo("pagos.ver_factura"),
  controller.obtenerFactura,
);

module.exports = router;
