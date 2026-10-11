const express = require("express");
const router = express.Router();

const asistenciaController = require("../controllers/asistencia.controller");
const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

router.post(
  "/materia/:materiaId",
  verificarAutenticacion,
  verificarPermisoCodigo("asistencias.registrar"),
  asistenciaController.registrarAsistenciaClase,
);

router.get(
  "/materia/:materiaId",
  verificarAutenticacion,
  verificarPermisoCodigo("asistencias.ver_materia"),
  asistenciaController.obtenerHistorialMateria,
);

router.get(
  "/mis-asistencias/:materiaId",
  verificarAutenticacion,
  verificarPermisoCodigo("asistencias.ver_propias"),
  asistenciaController.misAsistenciasPorMateria,
);

module.exports = router;
