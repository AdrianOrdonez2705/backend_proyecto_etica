const { Router } = require("express");
const estudianteController = require("../controllers/estudiante.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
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
  verificarPermisoCodigo("carrera.asignar_propia"),
  estudianteController.inscribirseCarrera,
);

router.post(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.crear"),
  estudianteController.registrarEstudiante,
);

router.put(
  "/:ci/asignar-carrera",
  verificarAutenticacion,
  verificarPermisoCodigo("carrera.asignar_propia"),
  estudianteController.asignarCarrera,
);

router.put(
  "/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.editar"),
  estudianteController.actualizarEstudiante,
);

router.delete(
  "/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.eliminar"),
  estudianteController.eliminarEstudiante,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.listar"),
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
  verificarAccesoPropioOAdmin("usuarios.ver"),
  estudianteController.obtenerEstudiantePorCI,
);

router.get(
  "/mis-notas/:materiaId",
  verificarAutenticacion,
  verificarPermisoCodigo("notas.ver_propias"),
  estudianteController.obtenerNotasMateria,
);

module.exports = router;
