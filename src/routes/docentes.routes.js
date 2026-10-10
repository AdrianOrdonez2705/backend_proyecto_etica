const { Router } = require("express");
const docenteController = require("../controllers/docente.controller");

const {
  verificarAutenticacion,
  verificarPermiso,
  verificarRol,
} = require("../middlewares/auth.middleware");

console.log("CARGÓ src/routes/docentes.routes.js");

const router = Router();

router.use((req, res, next) => {
  console.log("DOCENTES ROUTE:", {
    method: req.method,
    originalUrl: req.originalUrl,
    path: req.path,
  });
  next();
});

router.post(
  "/",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  docenteController.registrarDocente,
);

router.post(
  "/registrar-notas",
  verificarAutenticacion,
  verificarPermiso("registro de notas"),
  docenteController.registrarNotas,
);

router.put(
  "/editar-notas",
  verificarAutenticacion,
  verificarPermiso("registro de notas"),
  docenteController.editarNotas,
);

router.get(
  "/verificar-ci/:ci",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  docenteController.verificarCI,
);

router.get(
  "/:id_materia/notas",
  verificarAutenticacion,
  verificarPermiso("registro de notas"),
  docenteController.obtenerNotasEstudiantes,
);

router.get(
  "/:ci/materias",
  verificarAutenticacion,
  verificarPermiso("registro de asistencia"),
  docenteController.obtenerMateriasDocente,
);

router.put(
  "/:ci",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  docenteController.editarDocente,
);

router.delete(
  "/:ci",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  docenteController.eliminarDocente,
);

router.get(
  "/:ci",
  verificarAutenticacion,
  verificarPermiso("registro de usuarios"),
  docenteController.obtenerDocente,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarRol([1, 4]),
  docenteController.obtenerDocentes,
);

module.exports = router;
