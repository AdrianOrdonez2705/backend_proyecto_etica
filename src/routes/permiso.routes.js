const { Router } = require("express");
const permisoController = require("../controllers/permiso.controller");

const {
  verificarAutenticacion,
  verificarPermisoCodigo,
} = require("../middlewares/auth.middleware");

const router = Router();

router.get(
  "/",
  verificarAutenticacion,
  verificarPermisoCodigo("permisos.listar"),
  permisoController.listarPermisos,
);

module.exports = router;
