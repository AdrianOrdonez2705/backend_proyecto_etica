const { Router } = require("express");
const estudianteController = require("../controllers/estudiante.controller");

const {
  verificarAutenticacion,
  verificarPermiso,
  verificarAccesoPropioOAdmin,
} = require("../middlewares/auth.middleware");

const router = Router();

router.get(
  "/mi-carrera",
  verificarAutenticacion,
  estudianteController.obtenerMiCarrera,
);

router.post(
  "/inscribirse",
  verificarAutenticacion,
  estudianteController.inscribirseCarrera,
);

router.post(
  "/",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  estudianteController.registrarEstudiante,
);

router.put(
  "/:ci/asignar-carrera",
  verificarAutenticacion,
  estudianteController.asignarCarrera,
);

router.put(
  "/:ci",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  estudianteController.actualizarEstudiante,
);

router.delete(
  "/:ci",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  estudianteController.eliminarEstudiante,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  estudianteController.listarEstudiantes,
);

router.get(
  "/mi-perfil",
  verificarAutenticacion,
  estudianteController.obtenerMiPerfil,
);

router.get(
  "/:ci",
  verificarAutenticacion,
  verificarAccesoPropioOAdmin(),
  estudianteController.obtenerEstudiantePorCI,
);

router.get(
  "/mis-notas/:materiaId",
  verificarAutenticacion,
  estudianteController.obtenerNotasMateria,
);

module.exports = router;
