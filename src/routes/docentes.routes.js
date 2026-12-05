const { Router } = require("express");
const docenteController = require("../controllers/docente.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { verificarPropiedadMateria } = require("../middlewares/propiedad.middleware");
const { validarParametros } = require("../middlewares/validarParametros.middleware");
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
  verificarPropiedadMateria("body", "id_materia"),
  docenteController.registrarNotas,
);

router.put(
  "/editar-notas",
  verificarAutenticacion,
  verificarPermisoCodigo("notas.editar"),
  verificarPropiedadMateria("body", "id_materia"),
  docenteController.editarNotas,
);

router.get(
  "/verificar-ci/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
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
  validarParametros({ id_materia: "entero" }),
  verificarPermisoCodigo("notas.ver_materia"),
  verificarPropiedadMateria("params", "id_materia"),
  docenteController.obtenerNotasEstudiantes,
);

router.get(
  "/:ci/materias",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("materias.ver"),
  docenteController.obtenerMateriasDocente,
);

router.put(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.editar"),
  docenteController.editarDocente,
);

router.delete(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.eliminar"),
  docenteController.eliminarDocente,
);

router.get(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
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
