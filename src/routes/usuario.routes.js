const { Router } = require("express");
const usuarioController = require("../controllers/usuario.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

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
  verificarPermisoCodigo("usuarios.ver_academico"),
  usuarioController.verAcademico,
);

router.get(
  "/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.ver"),
  usuarioController.obtenerUsuario,
);

router.post(
  "/:ci/desbloquear",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.desbloquear"),
  usuarioController.desbloquearUsuario,
);

router.put(
  "/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.editar"),
  usuarioController.editarUsuario,
);

router.delete(
  "/:ci",
  verificarAutenticacion,
  verificarPermisoCodigo("usuarios.eliminar"),
  usuarioController.eliminarUsuario,
);

module.exports = router;
