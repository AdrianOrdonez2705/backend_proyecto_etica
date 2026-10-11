const { Router } = require("express");
const docenteController = require("../controllers/docente.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const router = Router();

router.post(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.crear"),
  docenteController.registrarDocente,
);

router.post(
  "/registrar-notas",
  verificarAutenticacion,
  verificarPermisoCodigo("notas.registrar"),
  docenteController.registrarNotas,
);

router.put(
  "/editar-notas",
  verificarAutenticacion,
  verificarPermisoCodigo("notas.editar"),
  docenteController.editarNotas,
);

router.get(
  "/verificar-ci/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.ver"),
  docenteController.verificarCI,
);

router.get(
  "/opciones",
  verificarAutenticacion,
  verificarPermisoCodigo("materias.ver"),
  docenteController.listarOpciones,
);

router.get(
  "/:id_materia/notas",
  verificarAutenticacion,
  verificarPermisoCodigo("notas.ver_materia"),
  docenteController.obtenerNotasEstudiantes,
);

router.get(
  "/:ci/materias",
  verificarAutenticacion,
  verificarPermisoCodigo("materias.ver"),
  docenteController.obtenerMateriasDocente,
);

router.put(
  "/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.editar"),
  docenteController.editarDocente,
);

router.delete(
  "/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.eliminar"),
  docenteController.eliminarDocente,
);

router.get(
  "/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.ver"),
  docenteController.obtenerDocente,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.listar"),
  docenteController.obtenerDocentes,
);

module.exports = router;
