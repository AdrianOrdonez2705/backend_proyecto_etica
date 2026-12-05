const { Router } = require("express");
const rolController = require("../controllers/rol.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const { validarParametros } = require("../middlewares/validarParametros.middleware");
const router = Router();

router.post(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("roles.crear"),
  rolController.crearRol,
);

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("roles.listar"),
  rolController.listarRoles,
);

router.get(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("roles.ver"),
  rolController.verRol,
);

router.put(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("roles.editar"),
  rolController.editarRol,
);

router.post(
  "/:id/permisos",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("roles.asignar_permisos"),
  rolController.asignarPermisos,
);

router.delete(
  "/:id",
  verificarAutenticacion,
  validarParametros({ id: "entero" }),
  verificarPermisoCodigo("roles.editar"),
  rolController.eliminarRol,
);

module.exports = router;
