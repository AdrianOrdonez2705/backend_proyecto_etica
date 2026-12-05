const { Router } = require("express");
const usuarioController = require("../controllers/usuario.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = Router();

router.post(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.crear"),
  usuarioController.crearUsuario,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.listar"),
  usuarioController.listarUsuarios,
);

router.get(
  "/:ci/academico",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.ver_academico"),
  usuarioController.verAcademico,
);

router.get(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.ver"),
  usuarioController.obtenerUsuario,
);

router.post(
  "/:ci/desbloquear",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.desbloquear"),
  usuarioController.desbloquearUsuario,
);

router.patch(
  "/:ci/rol",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.cambiar_rol"),
  usuarioController.cambiarRol,
);

router.put(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.editar"),
  usuarioController.editarUsuario,
);

router.delete(
  "/:ci",
  verificarAutenticacion,
  validarParametros({ ci: "ci" }),
  verificarPermisoCodigo("usuarios.eliminar"),
  usuarioController.eliminarUsuario,
);

module.exports = router;
