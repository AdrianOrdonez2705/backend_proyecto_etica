const { Router } = require("express");
const estudianteController = require("../controllers/estudiante.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
  verificarAccesoPropioOAdmin,
} = require("../middlewares/auth.middleware");

const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = Router();

router.get(
  "/mi-carrera",
  verificarAutenticacion,
  verificarPermisoCodigo("perfil.ver_propio"),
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
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("carrera.asignar_propia"),
  estudianteController.asignarCarrera,
);

router.put(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.editar"),
  estudianteController.actualizarEstudiante,
);

router.delete(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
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
  verificarPermisoCodigo("perfil.ver_propio"),
  estudianteController.obtenerMiPerfil,
);

router.get(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarAccesoPropioOAdmin("usuarios.ver"),
  estudianteController.obtenerEstudiantePorCI,
);

router.get(
  "/mis-notas/:materiaId",
  verificarAutenticacion,
  validarParametros({ materiaId: "entero" }),
  verificarPermisoCodigo("notas.ver_propias"),
  estudianteController.obtenerNotasMateria,
);

module.exports = router;
