const express = require("express");
const estudianteRoutes = require("./estudiante.routes");
const docenteRoutes = require("./docentes.routes");
const cursoRoutes = require("./curso.routes");
const administradorController = require("../controllers/administrador.controller");
const carreraRoutes = require("./carrera.routes");
const cursosExtraRoutes = require("./cursoExtracurricular.routes");
const aulaRoutes = require("./aula.routes");
const inscripcionRoutes = require("./inscripcion.routes");
const pagoRoutes = require("./pago.routes");
const asistenciaRoutes = require("./asistencia.routes");
const authController = require("../controllers/auth.controller");
const recuperacionController = require("../controllers/recuperacion.controller");
const authMiddleware = require("../middlewares/auth.middleware");
const certificateRoutes = require("./certificate.routes");
const rolRoutes = require("./rol.routes");
const permisoRoutes = require("./permiso.routes");
const usuarioRoutes = require("./usuario.routes");
const configuracionSeguridadRoutes = require("./configuracionSeguridad.routes");

const router = express.Router();

router.post("/auth/login", authController.login);
router.post("/auth/verificar-codigo", authController.verificarCodigo);
router.post("/auth/reenviar-codigo", authController.reenviarCodigo);
router.post("/auth/logout", authController.logout);
router.get("/auth/verificar", authController.verificarToken);
router.post(
  "/auth/recuperar-contrasenia",
  recuperacionController.solicitar,
);
router.get(
  "/auth/recuperar-contrasenia/verificar",
  recuperacionController.verificarToken,
);
router.post(
  "/auth/restablecer-contrasenia",
  recuperacionController.restablecer,
);
router.get(
  "/auth/permisos",
  authMiddleware.verificarAutenticacion,
  authController.obtenerPermisos,
);
router.post(
  "/auth/cambiar-contrasenia",
  authMiddleware.verificarAutenticacion,
  authController.cambiarContrasenia,
);

router.post(
  "/auth/cambiar-contrasenia-vencida",
  authMiddleware.verificarTokenCambioContrasenia,
  authController.cambiarContraseniaVencida,
);

router.get(
  "/auth/estado-contrasenia",
  authMiddleware.verificarAutenticacion,
  authController.estadoContrasenia,
);

router.use("/estudiantes", estudianteRoutes);

router.use("/docentes", docenteRoutes);

router.use("/cursos", cursoRoutes);

router.use("/cursos-extracurriculares", cursosExtraRoutes);

router.use("/inscripcion", inscripcionRoutes);

router.use("/asistencias", asistenciaRoutes);

router.use("/roles", rolRoutes);

router.use("/permisos", permisoRoutes);

router.use("/usuarios", usuarioRoutes);

router.post(
  "/administradores/registro",
  authMiddleware.verificarAutenticacion,
  authMiddleware.verificarPermisoCodigo("usuarios.crear"),
  administradorController.registrar,
);

router.use("/carreras", carreraRoutes);
router.use("/pagos", pagoRoutes);
router.use("/aulas", aulaRoutes);
router.use("/certificados", certificateRoutes);

router.use("/configuracion-seguridad", configuracionSeguridadRoutes);
router.use('/logs', require('./logs.routes'));

router.get(
  "/administradores",
  authMiddleware.verificarAutenticacion,
  authMiddleware.verificarPermisoCodigo("usuarios.listar"),
  administradorController.obtenerTodos,
);

router.patch(
  "/administradores/:ci",
  authMiddleware.verificarAutenticacion,
  authMiddleware.verificarPermisoCodigo("usuarios.editar"),
  administradorController.actualizarParcial,
);

router.delete(
  "/administradores/:ci",
  authMiddleware.verificarAutenticacion,
  authMiddleware.verificarPermisoCodigo("usuarios.eliminar"),
  administradorController.eliminar,
);

router.get("/test", (req, res) => {
  res.json({
    message: "API funcionando correctamente",
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
