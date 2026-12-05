const express = require("express");
const { verificarPropiedadMateria } = require("../middlewares/propiedad.middleware");
const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = express.Router();

const asistenciaController = require("../controllers/asistencia.controller");
const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

router.post(
  "/materia/:materiaId",
  verificarAutenticacion,
  validarParametros({ materiaId: "entero" }),
  verificarPermisoCodigo("asistencias.registrar"),
  verificarPropiedadMateria("params", "materiaId"),
  asistenciaController.registrarAsistenciaClase,
);

router.get(
  "/materia/:materiaId",
  verificarAutenticacion,
  validarParametros({ materiaId: "entero" }),
  verificarPermisoCodigo("asistencias.ver_materia"),
  verificarPropiedadMateria("params", "materiaId"),
  asistenciaController.obtenerHistorialMateria,
);

router.get(
  "/mis-asistencias/:materiaId",
  verificarAutenticacion,
  validarParametros({ materiaId: "entero" }),
  verificarPermisoCodigo("asistencias.ver_propias"),
  asistenciaController.misAsistenciasPorMateria,
);

module.exports = router;
