const { Router } = require("express");
const rolController = require("../controllers/rol.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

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
  verificarPermisoCodigo("roles.ver"),
  rolController.verRol,
);

router.put(
  "/:id",
  verificarAutenticacion,
  verificarPermisoCodigo("roles.editar"),
  rolController.editarRol,
);

router.post(
  "/:id/permisos",
  verificarAutenticacion,
  verificarPermisoCodigo("roles.asignar_permisos"),
  rolController.asignarPermisos,
);

router.delete(
  "/:id",
  verificarAutenticacion,
  verificarPermisoCodigo("roles.editar"),
  rolController.eliminarRol,
);

module.exports = router;
